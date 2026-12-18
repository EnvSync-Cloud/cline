import assert from "node:assert/strict";
import test from "node:test";
import { embeddingsFrom } from "./embed.js";

test("embeddingsFrom keeps provider order", () => {
  const vectors = embeddingsFrom({
    data: [
      { index: 1, embedding: [3, 4] },
      { index: 0, embedding: [1, 2] },
    ],
  });
  assert.deepEqual(vectors, [
    [1, 2],
    [3, 4],
  ]);
});

test("embeddingsFrom rejects an empty payload", () => {
  assert.throws(() => embeddingsFrom({ data: [] }), /no vectors/);
});
