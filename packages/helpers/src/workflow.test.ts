import assert from "node:assert/strict";
import test from "node:test";
import { canMoveToState, canTransition } from "./workflow.js";

const backlog = "backlog";
const canceled = "canceled";
const foreign = "foreign";

test("canTransition requires an edge when the issue already has a state", () => {
  assert.equal(canTransition([{ fromStateId: backlog, toStateId: canceled }], backlog, canceled), true);
  assert.equal(canTransition([{ fromStateId: backlog, toStateId: canceled }], foreign, canceled), false);
  assert.equal(canTransition([], null, canceled), true);
});

test("canMoveToState lets an issue enter a workflow whose graph does not contain its current state", () => {
  const states = [{ id: backlog }, { id: canceled }];
  const transitions = [{ fromStateId: backlog, toStateId: canceled }];
  assert.equal(canMoveToState(states, transitions, foreign, canceled), true);
  assert.equal(canMoveToState(states, transitions, null, canceled), true);
  assert.equal(canMoveToState(states, transitions, backlog, canceled), true);
  assert.equal(canMoveToState(states, [], backlog, canceled), false);
});
