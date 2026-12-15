import test from "node:test";
import assert from "node:assert/strict";
import { featuredPaperIds, nameKeys, reviewDrafts } from "./publicationReview.ts";

const evidence = { paperId: "paper", userId: "teacher", title: "Title", position: 1, authorName: "You Li" };
const author = { name: { en: "You Li" }, memberUserId: null };
const paper = { id: "paper", title: { en: "Title" }, authors: [{ name: { en: "Someone" }, memberUserId: null }, author] };

test("teacher review preserves order, unrelated authors and original draft, and is idempotent", () => {
  const [draft] = reviewDrafts([paper], [evidence]);
  assert.equal(draft.authors[0], paper.authors[0]);
  assert.equal(draft.authors[1].memberUserId, "teacher");
  assert.equal(author.memberUserId, null);
  assert.equal(reviewDrafts([draft], [evidence])[0], draft);
});

test("skip changed title, mismatched position, conflicting links or names and duplicate evidence", () => {
  for (const changed of [
    { ...paper, title: { en: "Changed" } }, { ...paper, authors: [...paper.authors].reverse() },
    { ...paper, authors: [author, author] }, { ...paper, authors: [author] },
    { ...paper, authors: [paper.authors[0], { ...author, memberUserId: "other" }] },
  ]) assert.equal(reviewDrafts([changed], [evidence])[0], changed);
  assert.equal(reviewDrafts([paper], [evidence, evidence])[0], paper);
  assert.equal(reviewDrafts([paper], [])[0], paper);
});

test("legacy homepage pick is used only when the new list is empty", () => {
  assert.deepEqual(featuredPaperIds({ featuredResearchIds: ["real"], featuredPublicationId: "old" }), ["real"]);
  assert.deepEqual(featuredPaperIds({ featuredResearchIds: [], featuredPublicationId: "old" }), ["old"]);
  assert.deepEqual(featuredPaperIds({}), []);
});

test("author suggestions handle reversed order and punctuation without matching blank names", () => {
  assert.ok(nameKeys("Li, You").includes("youli"));
  assert.ok(nameKeys("ＹＯＵ Li").includes("youli"));
  assert.deepEqual(nameKeys(" "), []);
});
