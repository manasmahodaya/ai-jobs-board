import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config } from "../src/config.js";
import { makeJob } from "../src/normalize.js";
import { buildSite } from "../src/publish/site.js";

describe("buildSite", () => {
  let tmpDir;
  let origSiteDir;
  let origSiteUrl;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-jobs-site-"));
    origSiteDir = config.siteDir;
    origSiteUrl = config.siteUrl;
    config.siteDir = tmpDir;
    config.siteUrl = "https://example.test/board";
  });

  after(() => {
    config.siteDir = origSiteDir;
    config.siteUrl = origSiteUrl;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("escapes XSS, enforces safeUrl in HTML and RSS, disambiguates colliding slugs, and copies static assets", () => {
    const jobs = [
      makeJob({
        id: "direct:1",
        source: "direct",
        company: 'Acme <script>alert(1)</script>',
        title: 'ML Engineer <img src=x onerror=alert(1)>',
        apply_url: "javascript:alert(1)",
        featured: true,
      }),
      makeJob({
        id: "rok:2",
        source: "remoteok",
        company: "Acme",
        title: "AI Engineer",
        remote: "remote",
        contact_email: "secret@acme.test",
        contact_handle: "@acme",
        apply_url: "https://remoteok.com/remote-jobs/2",
      }),
      makeJob({
        id: "gh:acme:3",
        source: "greenhouse",
        company: "Acme!",
        title: "AI Product Manager",
        apply_url: "https://boards.greenhouse.io/acme/jobs/3",
      }),
    ];

    const summary = buildSite(jobs);
    assert.equal(summary.jobs, 3);
    assert.equal(summary.companies, 3);

    const html = fs.readFileSync(path.join(tmpDir, "index.html"), "utf8");
    assert.equal(html.includes("<script>alert(1)</script>"), false);
    assert.equal(html.includes("<img src=x"), false);
    assert.equal(html.includes("javascript:alert(1)"), false);
    assert.ok(html.includes('href="#"'));
    assert.ok(html.includes('rel="noopener"'));
    assert.ok(html.includes('rel="noopener nofollow"'));
    assert.ok(html.includes('property="og:image" content="https://example.test/board/listing-cover.png"'));
    assert.ok(html.includes("--gold-ink:#fef3c7"));

    const feed = fs.readFileSync(path.join(tmpDir, "feed.xml"), "utf8");
    assert.equal(feed.includes("javascript:alert(1)"), false);
    assert.ok(feed.includes("<link>#</link>"));

    // Both "Acme" and "Acme!" should have distinct company pages.
    const slim = JSON.parse(fs.readFileSync(path.join(tmpDir, "jobs.json"), "utf8"));
    const acmeSlugs = new Set(slim.filter((j) => j.company.startsWith("Acme")).map((j) => j.company_slug));
    assert.equal(acmeSlugs.size, 3);
    assert.ok(slim.every((j) => !("contact_email" in j) && !("contact_handle" in j)));

    assert.ok(fs.existsSync(path.join(tmpDir, "listing-cover.png")));
    assert.ok(fs.existsSync(path.join(tmpDir, "sitemap.xml")));
    assert.ok(fs.existsSync(path.join(tmpDir, "robots.txt")));
  });
});
