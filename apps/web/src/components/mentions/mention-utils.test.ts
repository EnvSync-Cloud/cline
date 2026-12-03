import assert from "node:assert/strict";
import test from "node:test";
import { filterMembers, findMentionQuery, mentionHandle, splitMentions, type MentionMember } from "./mention-utils";

const maya: MentionMember = { id: "1", name: "Maya Chen", email: "maya@cline.app", avatarUrl: null };
const mayaOther: MentionMember = { id: "2", name: "Maya Ito", email: "maya@other.dev", avatarUrl: null };
const sofia: MentionMember = { id: "3", name: "Sofia Alvarez", email: "sofia@cline.app", avatarUrl: null };

test("mentionHandle uses the local part unless it clashes", () => {
  assert.equal(mentionHandle(sofia, [maya, sofia]), "sofia");
  assert.equal(mentionHandle(maya, [maya, mayaOther, sofia]), "maya@cline.app");
});

test("findMentionQuery only triggers at a word start", () => {
  assert.deepEqual(findMentionQuery("hi @ma", 6), { start: 3, end: 6, query: "ma" });
  assert.deepEqual(findMentionQuery("@", 1), { start: 0, end: 1, query: "" });
  assert.deepEqual(findMentionQuery("(@so", 4), { start: 1, end: 4, query: "so" });
  assert.equal(findMentionQuery("mail@ma", 7), null);
  assert.equal(findMentionQuery("no mention", 10), null);
});

test("filterMembers ranks prefix matches first", () => {
  assert.deepEqual(filterMembers([sofia, maya], "ma").map((member) => member.id), ["1"]);
  assert.deepEqual(filterMembers([maya, sofia], "alv").map((member) => member.id), ["3"]);
  assert.deepEqual(filterMembers([maya, sofia], "").map((member) => member.id), ["1", "3"]);
  assert.equal(filterMembers([maya, sofia], "zzz").length, 0);
  assert.equal(filterMembers([maya, sofia, mayaOther], "", 2).length, 2);
});

test("splitMentions keeps unknown handles as text", () => {
  const parts = splitMentions("ping @sofia and @nobody.", [maya, sofia]);
  assert.deepEqual(parts.map((part) => part.type), ["text", "mention", "text"]);
  assert.equal(parts[1]?.text, "@sofia");
  assert.deepEqual(splitMentions("no members here", []), [{ type: "text", text: "no members here" }]);
});

test("splitMentions resolves full emails and trims punctuation", () => {
  const parts = splitMentions("cc @maya@cline.app.", [maya, mayaOther]);
  const mention = parts.find((part) => part.type === "mention");
  assert.equal(mention?.type === "mention" ? mention.member.id : null, "1");
});
