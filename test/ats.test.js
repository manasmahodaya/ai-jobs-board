import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ashby, greenhouse, lever } from "../src/sources/ats.js";

const origFetch = globalThis.fetch;

describe("ATS connectors", () => {
  after(() => {
    globalThis.fetch = origFetch;
  });

  beforeEach(() => {
    globalThis.fetch = origFetch;
  });

  it("handles empty greenhouse locations as unspecified and detects remote/hybrid", async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({
      jobs: [
        { id: 1, title: "AI Engineer", location: { name: "" }, absolute_url: "https://a.com/1" },
        { id: 2, title: "ML Engineer", location: { name: "Remote - US" }, absolute_url: "https://a.com/2" },
        { id: 3, title: "AI Product Manager", location: { name: "Hybrid - NYC" }, absolute_url: "https://a.com/3" },
        { id: 4, title: "Research Scientist", location: { name: "San Francisco, CA" }, absolute_url: "https://a.com/4" },
      ],
    }), { status: 200 });

    const jobs = await greenhouse({ name: "Acme", slug: "acme" });
    assert.deepEqual(jobs.map((j) => j.remote), ["unspecified", "remote", "hybrid", "onsite"]);
  });

  it("checks ashby location fallback and omits unlisted jobs", async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({
      jobs: [
        { id: "1", title: "Hidden", isListed: false, jobUrl: "https://a.com/1" },
        { id: "2", title: "AI Engineer", location: "Hybrid - London", jobUrl: "https://a.com/2" },
      ],
    }), { status: 200 });

    const jobs = await ashby({ name: "Acme", slug: "acme" });
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].remote, "hybrid");
  });

  it("guards partial lever salaryRange and rejects non-ok responses", async () => {
    globalThis.fetch = async () => new Response(JSON.stringify([
      { id: "1", text: "AI Engineer", hostedUrl: "https://l.co/1", salaryRange: { currency: "USD", min: null, max: 200000 } },
      { id: "2", text: "ML Engineer", hostedUrl: "https://l.co/2", categories: { location: "Hybrid - SF" }, salaryRange: { currency: "USD", min: 150000, max: 200000 } },
    ]), { status: 200 });

    const jobs = await lever({ name: "Acme", slug: "acme" });
    assert.equal(jobs[0].salary, null);
    assert.equal(jobs[0].remote, "unspecified");
    assert.equal(jobs[1].salary, "USD 150000–200000");
    assert.equal(jobs[1].remote, "hybrid");

    globalThis.fetch = async () => new Response("Not Found", { status: 404 });
    await assert.rejects(() => lever({ name: "Acme", slug: "acme" }), /404/);
  });
});
