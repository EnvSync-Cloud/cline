export type Cursor = { t: string; id: string };

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeCursor(cursor: string): Cursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { t?: unknown; id?: unknown };
    if (typeof parsed.t !== "string" || typeof parsed.id !== "string" || !parsed.t || !parsed.id) return null;
    return { t: parsed.t, id: parsed.id };
  } catch {
    return null;
  }
}

/** Newest first. A cursor that does not match a row is an error so clients do not silently restart. */
export function pageItems<T extends { id: string; createdAt: string }>(rows: T[], limit: number, cursor: string | null): { data: T[]; nextCursor: string | null } {
  const size = Math.min(Math.max(limit, 1), 100);
  const sorted = [...rows].sort((left, right) => {
    if (left.createdAt === right.createdAt) return left.id < right.id ? 1 : left.id > right.id ? -1 : 0;
    return left.createdAt < right.createdAt ? 1 : -1;
  });
  let start = 0;
  if (cursor) {
    const decoded = decodeCursor(cursor);
    if (!decoded) throw new Error("Invalid cursor");
    const index = sorted.findIndex((row) => row.createdAt === decoded.t && row.id === decoded.id);
    if (index < 0) throw new Error("Invalid cursor");
    start = index + 1;
  }
  const data = sorted.slice(start, start + size);
  const last = data[data.length - 1];
  const nextCursor = data.length === size && start + size < sorted.length && last ? encodeCursor({ t: last.createdAt, id: last.id }) : null;
  return { data, nextCursor };
}