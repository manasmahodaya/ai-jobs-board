import { test } from "node:test";
import assert from "node:assert/strict";
import { clean, merge, tweetDate } from "../tools/merge-x-posts.js";

test("tweetDate decodes the snowflake timestamp", () => {
  assert.equal(tweetDate("2130402776056516857"), "2026-12-08T20:42:57Z");
});

test("clean rejects bad ids, handles and missing titles", () => {
  assert.equal(clean({ tweet_id: "abc", handle: "x", title: "Eng" }), null);
  assert.equal(clean({ tweet_id: "2130402776056516857", handle: "bad handle!", title: "Eng" }), null);
  assert.equal(clean({ tweet_id: "2130402776056516857", handle: "ok" }), null);
});

test("clean strips markup, bad urls and unknown enums", () => {
  const p = clean({
    tweet_id: "2130402776056516857", handle: "@founder", title: "<b>Founding</b> Engineer",
    remote: "sometimes", category: "nope", apply_url: "javascript:alert(1)", contact_email: "a@b.co",
    posted_at: "1999-01-01",
  });
  assert.equal(p.handle, "founder");
  assert.equal(p.title, "b Founding /b Engineer");
  assert.equal(p.remote, "unspecified");
  assert.equal(p.category, undefined);
  assert.equal(p.apply_url, undefined);
  assert.equal(p.contact_email, "a@b.co");
  assert.equal(p.posted_at, "2026-12-08T20:42:57Z");
});

test("merge skips duplicates and keeps existing entries untouched", () => {
  const existing = [{ tweet_id: "2129144935282770395", handle: "a", title: "Kept", posted_at: "2026-12-05T09:24:44Z" }];
  const { all, added } = merge(existing, [
    { tweet_id: "2129144935282770395", handle: "a", title: "Changed" },
    { tweet_id: "2130402776056516857", handle: "b", title: "New" },
    { tweet_id: "2130402776056516857", handle: "b", title: "Dup" },
  ]);
  assert.equal(added.length, 1);
  assert.equal(all[0].title, "New");
  assert.equal(all[1].title, "Kept");
});
