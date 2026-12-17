import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { config } from "../src/config.js";
import { makeJob } from "../src/normalize.js";
import { buildSite } from "../src/publish/site.js";
import { founderItems, widgetScript } from "../src/publish/widget.js";

const founder = (id, daysAgo, extra = {}) => makeJob({
  id: `xm:${id}`, source: "x", company: `Co ${id}`, title: `Role ${id}`,
  source_url: `https://x.com/f${id}/status/${id}`, apply_url: `https://x.com/f${id}/status/${id}`,
  contact_handle: `@f${id}`, posted_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  tags: ["founder-post"], summary: `Co ${id} is hiring.`, ...extra,
});

describe("founderItems", () => {
  it("keeps only founder posts with a real link, newest first, in the public shape", () => {
    const items = founderItems([
      founder(1, 5),
      founder(2, 1, { location: "Bengaluru", remote: "hybrid" }),
      founder(3, 2, { source_url: "javascript:alert(1)" }),
      makeJob({ id: "rok:9", source: "remoteok", company: "Other", title: "Not a founder post", apply_url: "https://example.com" }),
    ]);
    assert.deepEqual(items.map((i) => i.title), ["Role 2", "Role 1"]);
    assert.deepEqual(Object.keys(items[0]).sort(), ["company", "handle", "location", "posted_at", "remote", "salary", "summary", "title", "url"]);
    assert.equal(items[0].url, "https://x.com/f2/status/2");
    assert.equal(items[0].location, "Bengaluru");
  });
});

describe("widget script", () => {
  it("is valid JavaScript and escapes post fields before inserting them", async () => {
    const code = widgetScript();
    assert.doesNotThrow(() => new vm.Script(code));

    // Run it against a tiny fake DOM with a hostile post.
    const host = { attrs: { "data-limit": "3" }, getAttribute(k) { return this.attrs[k] ?? null; },
      attachShadow() { return (this.shadow = { innerHTML: "" }); } };
    const evil = { title: '<img src=x onerror=alert(1)>', company: "Acme", handle: "@a", location: "Pune", remote: "remote",
      salary: null, posted_at: new Date().toISOString(), url: "javascript:alert(1)", summary: "<script>x</script>" };
    const context = {
      document: { currentScript: { src: "https://example.test/board/widget.js" }, readyState: "complete",
        querySelectorAll: () => [host] },
      fetch: async (url) => {
        assert.equal(url, "https://example.test/board/widget/founders.json");
        return { ok: true, json: async () => ({ items: [evil] }) };
      },
      location: { hostname: "blog.test" }, window: {}, Date,
    };
    vm.runInNewContext(code, context);
    await new Promise((r) => setTimeout(r, 20));
    const html = host.shadow.innerHTML;
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(html, /<img|<script>x/);
    assert.doesNotMatch(html, /href="javascript:/);
    assert.match(html, /Founders hiring now/);
    assert.match(html, /utm_source=blog\.test/);
  });
});

describe("buildSite widget output", () => {
  let tmpDir, origSiteDir;
  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-jobs-widget-"));
    origSiteDir = config.siteDir;
    config.siteDir = tmpDir;
  });
  after(() => {
    config.siteDir = origSiteDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("writes the script, data, iframe page and get-the-widget page", () => {
    buildSite([founder(1, 1), makeJob({ id: "rok:2", source: "remoteok", company: "B", title: "Dev", apply_url: "https://b.test" })]);
    for (const f of ["widget.js", "widget/founders.json", "widget/embed.html", "widget/index.html"]) {
      assert.ok(fs.existsSync(path.join(tmpDir, f)), `${f} missing`);
    }
    const data = JSON.parse(fs.readFileSync(path.join(tmpDir, "widget/founders.json"), "utf8"));
    assert.equal(data.items.length, 1);
    assert.equal(data.items[0].title, "Role 1");
    assert.match(fs.readFileSync(path.join(tmpDir, "index.html"), "utf8"), /href="widget\/">Free widget/);
    assert.match(fs.readFileSync(path.join(tmpDir, "sitemap.xml"), "utf8"), /\/widget\/<\/loc>/);
  });
});
