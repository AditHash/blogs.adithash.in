import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { publishChecks, suggestSlug } from "../src/lib/draft.js";
import { DraftStore } from "../src/lib/draft-store.js";
import { edits } from "../src/lib/text-edits.js";

const post = {
  id: "p1", version: 1, status: "draft", title: "T", slug: "t", description: "D",
  body_markdown: "Body", tags: [], cover_media_id: null, cover_alt: "",
};
const problem = (code) => Object.assign(new Error(code), { code, details: {} });

/** A pretend server that keeps one post and applies the same version rule as the API. */
function server(saved = post) {
  const state = { post: { ...saved }, requests: [], fail: null };
  state.call = async (method, path, body) => {
    state.requests.push([method, path, body]);
    if (state.fail) throw state.fail;
    if (method === "GET") return { ...state.post };
    if (method === "PATCH" && body.version !== state.post.version) throw problem("stale_draft");
    if (body?.slug === "taken") throw problem("slug_taken");
    const { version, ...changes } = body ?? {};
    state.post = { ...post, ...state.post, ...changes, version: state.post.version + 1 };
    return { ...state.post };
  };
  return state;
}

test("only changed fields are sent, after a pause", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const api = server();
  const store = new DraftStore(post, api.call);
  store.edit({ title: "A" });
  store.edit({ title: "AB" });
  t.mock.timers.tick(1400);
  assert.equal(api.requests.length, 0);
  t.mock.timers.tick(200);
  await store.save();
  assert.deepEqual(api.requests, [["PATCH", "/admin/posts/p1", { version: 1, title: "AB" }]]);
  assert.equal(store.state.status, "saved");
  assert.equal(store.hasUnsavedText, false);
});

test("text typed during a save is saved next, one request at a time", async () => {
  const api = server();
  const store = new DraftStore(post, async (...request) => {
    if (api.requests.length === 0) store.edit({ body_markdown: "Body and more" });
    return api.call(...request);
  });
  store.edit({ body_markdown: "Body and" });
  assert.equal(await store.save(), true);
  assert.deepEqual(api.requests.map(([, , body]) => body.version), [1, 2]);
  assert.equal(api.post.body_markdown, "Body and more");
});

test("a new draft is created once, by its first change", async () => {
  const api = server({ ...post, version: 0 });
  const created = mock.fn();
  const store = new DraftStore(undefined, api.call, created);
  await store.save();
  assert.equal(api.requests.length, 0);
  store.edit({ title: "New" });
  await Promise.all([store.save(), store.save()]);
  assert.deepEqual(api.requests.map(([method]) => method), ["POST"]);
  assert.equal(created.mock.callCount(), 1);
});

test("a failed save keeps the text and is tried again", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const api = server();
  const store = new DraftStore(post, api.call);
  api.fail = problem("offline");
  store.edit({ title: "Kept" });
  assert.equal(await store.save(), false);
  assert.equal(store.state.status, "failed");
  assert.equal(store.state.draft.title, "Kept");
  api.fail = null;
  t.mock.timers.tick(15_000);
  assert.equal(await store.save(), true);
  assert.equal(api.post.title, "Kept");
});

test("a change made elsewhere is never overwritten without asking", async () => {
  const api = server();
  const store = new DraftStore(post, api.call);
  Object.assign(api.post, { version: 5, title: "Theirs" });
  store.edit({ title: "Mine" });
  assert.equal(await store.save(), false);
  assert.equal(store.state.status, "conflict");
  assert.equal(await store.save(), false);
  assert.equal(api.post.title, "Theirs");

  assert.equal(await store.keepMine(), true);
  assert.equal(api.post.title, "Mine");

  Object.assign(api.post, { version: 9, title: "Theirs again" });
  store.edit({ title: "Mine again" });
  await store.save();
  await store.useTheirs();
  assert.equal(store.state.draft.title, "Theirs again");
  assert.equal(store.hasUnsavedText, false);
});

test("a save whose answer was lost is not a conflict", async () => {
  const api = server();
  const store = new DraftStore(post, api.call);
  Object.assign(api.post, { version: 2, title: "Arrived" });
  store.edit({ title: "Arrived" });
  assert.equal(await store.save(), true);
  assert.equal(store.state.post.version, 2);
});

test("a bad or taken URL does not stop the text from being saved", async () => {
  const api = server();
  const store = new DraftStore(post, api.call);
  store.edit({ slug: "Not Valid", title: "One" });
  await store.save();
  assert.equal(api.post.title, "One");
  store.edit({ slug: "taken", title: "Two" });
  await store.save();
  assert.equal(api.post.title, "Two");
  assert.equal(api.post.slug, "t");
  assert.ok(store.problems.slug);
  store.edit({ slug: "free" });
  await store.save();
  assert.equal(api.post.slug, "free");
});

test("publishing saves first, and stops if that fails", async () => {
  const api = server();
  const store = new DraftStore(post, api.call);
  store.edit({ title: "Final" });
  await store.act("publish");
  assert.deepEqual(api.requests.map(([method, path]) => `${method} ${path}`), [
    "PATCH /admin/posts/p1",
    "POST /admin/posts/p1/publish",
  ]);
  assert.deepEqual(api.requests[1][2], { version: 2 });

  api.fail = problem("sign_in_required");
  store.edit({ title: "Later" });
  await assert.rejects(store.act("publish"), { code: "not_saved" });
});

test("publishing is blocked until uploads finish", () => {
  const draft = { ...post, tags: ["AI"] };
  assert.deepEqual(publishChecks(draft, {}), { blocking: [], advice: [] });
  const body_markdown = "![Describe this image](upload:abc-1)";
  const checks = publishChecks({ ...draft, body_markdown }, {});
  assert.equal(checks.blocking.length, 1);
  assert.equal(checks.advice.length, 1);
});

test("URLs are suggested from titles", () => {
  assert.equal(suggestSlug("  Café & C++: a “guide”! "), "cafe-c-a-guide");
  assert.equal(suggestSlug("নমস্কার"), "");
  assert.match(suggestSlug("word ".repeat(60)), /^[a-z-]{1,100}(?<!-)$/);
});

test("toolbar actions", () => {
  const run = (name, value, start, end) => {
    const edit = edits[name](value, start, end);
    return value.slice(0, edit.start) + edit.text + value.slice(edit.end);
  };
  assert.equal(run("bold", "a word", 2, 6), "a **word**");
  assert.equal(run("bold", "a **word**", 4, 8), "a word");
  assert.equal(run("heading2", "one\ntwo", 5, 5), "one\n## two");
  assert.equal(run("heading2", "## two", 3, 3), "two");
  assert.equal(run("numbers", "a\nb", 0, 3), "1. a\n2. b");
  assert.equal(run("bullets", "- a\n- b", 0, 7), "a\nb");
  assert.equal(run("codeBlock", "text", 4, 4), "text\n\n```python\ncode\n```\n\n");
});
