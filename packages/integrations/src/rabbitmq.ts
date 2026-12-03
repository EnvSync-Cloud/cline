/**
 * Optional RabbitMQ webhook bus. AMQP is never imported at module top level.
 *
 * Retry design: tier queues `retry.{30s,2m,10m,1h,6h}` are bound to direct
 * exchange `webhooks.retry` by those routing keys. Each queue sets
 * `x-message-ttl` and `x-dead-letter-exchange=webhooks.retry.return` (fanout)
 * with no fixed DL routing key. When the TTL fires, the message lands on
 * queue `retry.return`. The worker reads header `x-origin-route` and
 * republishes to `webhooks.out` (outbound) or `webhooks.in` (inbound).
 * RabbitMQ cannot pick a per-message dead-letter routing key, so the return
 * queue is the single hop that restores the original route.
 */
import { WEBHOOK_RETRY_LIMIT, getEnv, resetEnvCache } from "@cline/config";
import { failWebhookDelivery, getWebhookDelivery, requeueWebhookDelivery } from "@cline/db";
import { mapIncidentToIssue } from "./betterstack.js";
import { syncGitHubEvent } from "./github.js";
import { attemptWebhookDelivery } from "./webhooks.js";

export type OutboundRoute = "agent" | "discord" | "slack" | "email" | "integration";
export type WebhookKind = "inbound" | "outbound";

export type WebhookEnvelope = {
  id: string;
  kind: WebhookKind;
  provider: string;
  event: string;
  receivedAt: string;
  attempts: number;
  payload: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
  deliveryId?: string;
  route?: OutboundRoute | string;
};

export type PublishResult = { ok: true; id: string } | { ok: false; reason: string };

type AmqpConnection = {
  createChannel(): Promise<AmqpChannel>;
  createConfirmChannel(): Promise<AmqpConfirmChannel>;
  on(event: string, listener: (...args: unknown[]) => void): void;
  close(): Promise<void>;
};

type ConsumeMessage = {
  content: Buffer;
  fields: { routingKey: string; deliveryTag: number };
  properties: { headers?: Record<string, unknown>; messageId?: string };
};

type AmqpChannel = {
  assertExchange(name: string, type: string, opts: Record<string, unknown>): Promise<unknown>;
  assertQueue(name: string, opts: Record<string, unknown>): Promise<unknown>;
  bindQueue(queue: string, exchange: string, key: string): Promise<unknown>;
  prefetch(n: number): Promise<unknown>;
  consume(queue: string, fn: (msg: ConsumeMessage | null) => void, opts?: { noAck?: boolean }): Promise<{ consumerTag: string }>;
  get(queue: string, opts?: { noAck?: boolean }): Promise<ConsumeMessage | false>;
  cancel(tag: string): Promise<unknown>;
  ack(msg: ConsumeMessage): void;
  publish(exchange: string, key: string, body: Buffer, opts: Record<string, unknown>): boolean;
  close(): Promise<void>;
};

type AmqpConfirmChannel = AmqpChannel & {
  waitForConfirms(): Promise<void>;
};

type Handler = (envelope: WebhookEnvelope) => Promise<void>;

const EX_IN = "webhooks.in";
const EX_OUT = "webhooks.out";
const EX_RETRY = "webhooks.retry";
const EX_RETURN = "webhooks.retry.return";
const EX_DLX = "webhooks.dlx";
const Q_IN = "in.webhooks";
const Q_RETURN = "retry.return";
const Q_DLQ = "webhooks.dlq";
const OUT_ROUTES: OutboundRoute[] = ["agent", "discord", "slack", "email", "integration"];

const DEFAULT_TIERS: { key: string; ttl: number }[] = [
  { key: "30s", ttl: 30_000 },
  { key: "2m", ttl: 120_000 },
  { key: "10m", ttl: 600_000 },
  { key: "1h", ttl: 3_600_000 },
  { key: "6h", ttl: 21_600_000 },
];

let tiers = DEFAULT_TIERS.map((tier) => ({ ...tier }));

/** Test-only. Shortens retry TTLs. Pass undefined to restore production tiers. */
export function __setRetryTiersForTest(next?: { key: string; ttl: number }[]): void {
  tiers = (next ?? DEFAULT_TIERS).map((tier) => ({ ...tier }));
}

export function isAmqpEnabled(): boolean {
  return getEnv().AMQP_URL.trim().length > 0;
}

const outboundHandlers = new Map<OutboundRoute, Handler>();

export function registerOutboundHandler(route: OutboundRoute, fn: Handler): void {
  outboundHandlers.set(route, fn);
}

let connection: AmqpConnection | null = null;
let connecting: Promise<AmqpConnection | null> | null = null;
let closed = false;
let backoff = 1000;
const publishers: AmqpConfirmChannel[] = [];
let publishCursor = 0;
const consumerChannels: AmqpChannel[] = [];
const consumerTags: string[] = [];
let inflight = 0;
let restartConsumers: (() => Promise<void>) | null = null;

async function loadAmqp(): Promise<{ connect: (url: string) => Promise<AmqpConnection> }> {
  const mod = (await import("amqplib")) as { connect: (url: string) => Promise<AmqpConnection> };
  return mod;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function assertWebhookTopology(channel: AmqpChannel): Promise<void> {
  await channel.assertExchange(EX_IN, "topic", { durable: true });
  await channel.assertQueue(Q_IN, { durable: true });
  await channel.bindQueue(Q_IN, EX_IN, "#");

  await channel.assertExchange(EX_OUT, "direct", { durable: true });
  for (const route of OUT_ROUTES) {
    const queue = `out.${route}`;
    await channel.assertQueue(queue, { durable: true });
    await channel.bindQueue(queue, EX_OUT, route);
  }

  await channel.assertExchange(EX_RETURN, "fanout", { durable: true });
  await channel.assertQueue(Q_RETURN, { durable: true });
  await channel.bindQueue(Q_RETURN, EX_RETURN, "");

  await channel.assertExchange(EX_RETRY, "direct", { durable: true });
  for (const tier of tiers) {
    const queue = `retry.${tier.key}`;
    await channel.assertQueue(queue, {
      durable: true,
      arguments: {
        "x-message-ttl": tier.ttl,
        "x-dead-letter-exchange": EX_RETURN,
      },
    });
    await channel.bindQueue(queue, EX_RETRY, tier.key);
  }

  await channel.assertExchange(EX_DLX, "topic", { durable: true });
  await channel.assertQueue(Q_DLQ, { durable: true });
  await channel.bindQueue(Q_DLQ, EX_DLX, "#");
}

async function openConnection(): Promise<AmqpConnection | null> {
  if (!isAmqpEnabled() || closed) return null;
  if (connection) return connection;
  if (connecting) return connecting;
  connecting = (async () => {
    const url = getEnv().AMQP_URL;
    try {
      const amqp = await loadAmqp();
      // RabbitMQ 4.x rejects amqplib's default frame_max of 4096 (min 8192), so request a larger frame unless the URL sets one.
      const conn = await amqp.connect(/[?&]frameMax=/.test(url) ? url : `${url}${url.includes("?") ? "&" : "?"}frameMax=131072`);
      conn.on("error", () => undefined);
      conn.on("close", () => {
        connection = null;
        publishers.length = 0;
        consumerChannels.length = 0;
        if (!closed) void reconnect();
      });
      connection = conn;
      backoff = 1000;
      const setup = await conn.createChannel();
      await assertWebhookTopology(setup);
      await setup.close();
      if (restartConsumers) await restartConsumers();
      return conn;
    } catch (error) {
      connection = null;
      console.error("[amqp] connect failed", error instanceof Error ? error.message : error);
      return null;
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

async function reconnect(): Promise<void> {
  while (!closed && isAmqpEnabled() && !connection) {
    const jitter = Math.floor(Math.random() * 250);
    await sleep(backoff + jitter);
    backoff = Math.min(backoff * 2, 30_000);
    const conn = await openConnection();
    if (conn) return;
  }
}

async function publisherChannel(): Promise<AmqpConfirmChannel | null> {
  const conn = await openConnection();
  if (!conn) return null;
  if (publishers.length < 4) {
    try {
      const channel = await conn.createConfirmChannel();
      publishers.push(channel);
    } catch {
      return null;
    }
  }
  if (publishers.length === 0) return null;
  const channel = publishers[publishCursor % publishers.length]!;
  publishCursor += 1;
  return channel;
}

function encode(envelope: WebhookEnvelope, extra: Record<string, unknown> = {}): { body: Buffer; opts: Record<string, unknown> } {
  return {
    body: Buffer.from(JSON.stringify(envelope)),
    opts: {
      persistent: true,
      contentType: "application/json",
      deliveryMode: 2,
      messageId: envelope.id,
      headers: {
        "x-attempts": envelope.attempts,
        "x-kind": envelope.kind,
        "x-origin-route": envelope.route ?? `${envelope.provider}.${envelope.event}`,
        ...extra,
      },
    },
  };
}

async function publish(exchange: string, key: string, envelope: WebhookEnvelope, extra?: Record<string, unknown>): Promise<PublishResult> {
  if (!isAmqpEnabled()) return { ok: false, reason: "amqp-disabled" };
  try {
    const channel = await publisherChannel();
    if (!channel) return { ok: false, reason: "broker-down" };
    const { body, opts } = encode(envelope, extra);
    channel.publish(exchange, key, body, opts);
    await channel.waitForConfirms();
    return { ok: true, id: envelope.id };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "publish-failed" };
  }
}

export function publishInbound(provider: string, event: string, envelope: WebhookEnvelope): Promise<PublishResult> {
  return publish(EX_IN, `${provider}.${event}`, { ...envelope, kind: "inbound", provider, event });
}

export function publishOutbound(route: OutboundRoute, envelope: WebhookEnvelope): Promise<PublishResult> {
  return publish(EX_OUT, route, { ...envelope, kind: "outbound", route });
}

export function publishRetry(route: string, envelope: WebhookEnvelope, attempt: number): Promise<PublishResult> {
  const tier = tiers[Math.min(Math.max(attempt, 1) - 1, tiers.length - 1)] ?? tiers[tiers.length - 1]!;
  const next = { ...envelope, attempts: attempt, route };
  return publish(EX_RETRY, tier.key, next, { "x-origin-route": route, "x-attempts": attempt });
}

export function publishDlq(envelope: WebhookEnvelope, error: string): Promise<PublishResult> {
  return publish(EX_DLX, envelope.kind === "inbound" ? "inbound" : String(envelope.route ?? "outbound"), envelope, {
    "x-error": error.slice(0, 500),
    "x-attempts": envelope.attempts,
    "x-origin-queue": envelope.kind === "inbound" ? Q_IN : `out.${envelope.route ?? "agent"}`,
  });
}

function parseEnvelope(msg: ConsumeMessage): WebhookEnvelope | null {
  try {
    const value = JSON.parse(msg.content.toString("utf8")) as WebhookEnvelope;
    if (!value || typeof value !== "object" || !value.id || !value.kind) return null;
    return value;
  } catch {
    return null;
  }
}

class PermanentDeliveryFailure extends Error {}

async function defaultOutbound(route: OutboundRoute, envelope: WebhookEnvelope): Promise<void> {
  const custom = outboundHandlers.get(route);
  if (custom) {
    await custom(envelope);
    return;
  }
  if (route === "agent") {
    if (!envelope.deliveryId) throw new Error("missing deliveryId");
    await attemptWebhookDelivery(envelope.deliveryId);
    // Postgres owns the status. A row still pending/failed after the attempt means delivery did not succeed,
    // so surface it to the broker to use the retry tiers / DLQ.
    const row = await getWebhookDelivery(envelope.deliveryId);
    if (row && row.status === "pending") throw new Error(row.lastError ?? "delivery failed; retrying");
    if (row && row.status === "failed") throw new PermanentDeliveryFailure(row.lastError ?? "delivery failed");
    return;
  }
  console.info(`[amqp] stub outbound ${route}`, envelope.id);
}

export async function processInboundWebhook(provider: string, event: string, payload: unknown, meta?: { deliveryId?: string | null; rawBody?: string; headers?: Record<string, string> }): Promise<void> {
  if (provider === "github") {
    await syncGitHubEvent(event, payload, { deliveryId: meta?.deliveryId ?? null });
    return;
  }
  if (provider === "betterstack") {
    await mapIncidentToIssue(payload, meta?.rawBody ?? JSON.stringify(payload ?? {}));
    return;
  }
  const { dispatchInbound } = await import("./providers/install.js");
  await dispatchInbound(provider, event, payload, { rawBody: meta?.rawBody, headers: meta?.headers });
}

async function handleEnvelope(queue: string, envelope: WebhookEnvelope): Promise<void> {
  if (queue === Q_IN || (queue === Q_RETURN && envelope.kind === "inbound")) {
    await processInboundWebhook(envelope.provider, envelope.event, envelope.payload, { deliveryId: envelope.deliveryId, rawBody: envelope.rawBody, headers: envelope.headers });
    return;
  }
  const route = (envelope.route ?? queue.replace(/^out\./, "")) as OutboundRoute;
  if (OUT_ROUTES.includes(route)) {
    await defaultOutbound(route, envelope);
    return;
  }
  throw new Error(`unknown route ${route}`);
}

async function onMessage(channel: AmqpChannel, queue: string, msg: ConsumeMessage | null): Promise<void> {
  if (!msg) return;
  inflight += 1;
  try {
    const envelope = parseEnvelope(msg);
    if (!envelope) {
      const poison: WebhookEnvelope = {
        id: msg.properties.messageId || `poison-${Date.now()}`,
        kind: "outbound",
        provider: "unknown",
        event: "poison",
        receivedAt: new Date().toISOString(),
        attempts: WEBHOOK_RETRY_LIMIT,
        payload: msg.content.toString("utf8").slice(0, 2000),
      };
      await publishDlq(poison, "unparseable");
      channel.ack(msg);
      return;
    }
    try {
      await handleEnvelope(queue, envelope);
      channel.ack(msg);
    } catch (error) {
      const message = error instanceof Error ? error.message : "handler failed";
      const attempts = (envelope.attempts ?? 0) + 1;
      const permanent = error instanceof PermanentDeliveryFailure;
      if (!permanent && attempts < WEBHOOK_RETRY_LIMIT) {
        const route = envelope.kind === "inbound" ? `${envelope.provider}.${envelope.event}` : String(envelope.route ?? "agent");
        const published = await publishRetry(route, { ...envelope, attempts }, attempts);
        if (!published.ok) throw new Error(published.reason);
      } else {
        await publishDlq({ ...envelope, attempts }, message);
        if (envelope.deliveryId && !permanent) await failWebhookDelivery(envelope.deliveryId, message);
      }
      channel.ack(msg);
    }
  } finally {
    inflight -= 1;
  }
}

async function consumeQueue(conn: AmqpConnection, queue: string): Promise<void> {
  const channel = await conn.createChannel();
  const prefetch = getEnv().AMQP_PREFETCH || 10;
  await channel.prefetch(prefetch);
  consumerChannels.push(channel);
  const { consumerTag } = await channel.consume(queue, (msg) => {
    void onMessage(channel, queue, msg);
  });
  consumerTags.push(consumerTag);
}

export async function startWebhookWorker(_options?: { queues?: string[] }): Promise<{ stop: () => Promise<void> }> {
  closed = false;
  resetEnvCache();
  const queues = _options?.queues ?? [Q_IN, ...OUT_ROUTES.map((route) => `out.${route}`), Q_RETURN];
  restartConsumers = async () => {
    const conn = connection;
    if (!conn) return;
    for (const queue of queues) await consumeQueue(conn, queue);
  };
  const conn = await openConnection();
  if (!conn) throw new Error("AMQP_URL is unset or the broker is unreachable");
  if (consumerChannels.length === 0) await restartConsumers();
  return {
    async stop() {
      closed = true;
      restartConsumers = null;
      const connNow = connection;
      while (inflight > 0) await sleep(25);
      for (const channel of consumerChannels) {
        try {
          await channel.close();
        } catch {
          /* already closed */
        }
      }
      consumerChannels.length = 0;
      consumerTags.length = 0;
      await closeAmqp();
      void connNow;
    },
  };
}

function queueDeclare(name: string): { name: string; opts: Record<string, unknown> } {
  const tier = tiers.find((item) => name === `retry.${item.key}`);
  if (tier) {
    return { name, opts: { durable: true, passive: true, arguments: { "x-message-ttl": tier.ttl, "x-dead-letter-exchange": EX_RETURN } } };
  }
  return { name, opts: { durable: true, passive: true } };
}

/** Passive depth check. When AMQP is off, returns enabled:false and does not connect. */
export async function webhookQueueStatus(): Promise<{ enabled: boolean; queues: { name: string; messages: number; consumers: number }[] }> {
  if (!isAmqpEnabled()) return { enabled: false, queues: [] };
  const conn = await openConnection();
  if (!conn) return { enabled: true, queues: [] };
  const channel = await conn.createChannel();
  const queues: { name: string; messages: number; consumers: number }[] = [];
  const names = [Q_IN, ...OUT_ROUTES.map((route) => `out.${route}`), ...tiers.map((tier) => `retry.${tier.key}`), Q_RETURN, Q_DLQ];
  try {
    for (const name of names) {
      const spec = queueDeclare(name);
      const info = (await channel.assertQueue(spec.name, spec.opts)) as { messageCount?: number; consumerCount?: number };
      queues.push({ name, messages: info.messageCount ?? 0, consumers: info.consumerCount ?? 0 });
    }
  } finally {
    try {
      await channel.close();
    } catch {
      /* ignore */
    }
  }
  return { enabled: true, queues };
}

export async function replayDlq(options?: { limit?: number; route?: string }): Promise<{ replayed: number }> {
  const conn = await openConnection();
  if (!conn) return { replayed: 0 };
  const channel = await conn.createChannel();
  const limit = options?.limit ?? 50;
  let replayed = 0;
  try {
    for (let i = 0; i < limit; i += 1) {
      const got = await channel.get(Q_DLQ, { noAck: false });
      if (!got) break;
      const msg = got;
      const envelope = parseEnvelope(msg);
      channel.ack(msg);
      if (!envelope) continue;
      const headerRoute = String(msg.properties.headers?.["x-origin-route"] ?? envelope.route ?? "");
      if (options?.route && headerRoute !== options.route && envelope.route !== options.route) continue;
      const reset = { ...envelope, attempts: 0 };
      if (envelope.kind === "inbound") {
        await publishInbound(envelope.provider, envelope.event, reset);
      } else {
        const route = (envelope.route ?? "agent") as OutboundRoute;
        await publishOutbound(route, reset);
      }
      if (envelope.deliveryId) await requeueWebhookDelivery(envelope.deliveryId).catch(() => false);
      replayed += 1;
    }
  } finally {
    try {
      await channel.close();
    } catch {
      /* ignore */
    }
  }
  return { replayed };
}

export async function closeAmqp(): Promise<void> {
  closed = true;
  for (const channel of [...publishers, ...consumerChannels]) {
    try {
      await channel.close();
    } catch {
      /* ignore */
    }
  }
  publishers.length = 0;
  consumerChannels.length = 0;
  const conn = connection;
  connection = null;
  if (conn) {
    try {
      await conn.close();
    } catch {
      /* ignore */
    }
  }
  closed = false;
}
