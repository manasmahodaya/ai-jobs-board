import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseHnComment } from "../src/sources/community.js";

describe("parseHnComment", () => {
  it("parses standard HN hiring posts, strips trailing URL punctuation, and decodes entities", () => {
    const job = parseHnComment({
      id: 42001,
      author: "founder",
      created_at: "2026-11-01T12:00:00.000Z",
      text: 'Acme&#x27;s AI Lab (YC W25) | Senior ML Engineer | San Francisco &amp; Remote | $180k&ndash;$220k<p>We build LLM agents. Email hiring [at] acme.ai or apply at <a href="https://acme.ai/careers/ml">https:&#x2F;&#x2F;acme.ai&#x2F;careers&#x2F;ml</a>.',
    });

    assert.ok(job);
    assert.equal(job.id, "hn:42001");
    assert.equal(job.company, "Acme's AI Lab");
    assert.equal(job.title, "Senior ML Engineer");
    assert.equal(job.remote, "remote");
    assert.equal(job.salary, "$180k–$220k");
    assert.equal(job.apply_url, "https://acme.ai/careers/ml");
    assert.equal(job.contact_email, "hiring@acme.ai");
    assert.equal(job.contact_handle, "hn:founder");
    assert.equal(job.category, "ml");
  });

  it("handles parenthetical-only company segment and categorizes Multiple roles from body", () => {
    const job = parseHnComment({
      id: 42002,
      author: "cto",
      created_at: "2026-11-01T12:00:00.000Z",
      text: "(Stealth AI) | Remote | https://stealth.example/jobs.<p>Hiring a Senior Machine Learning Engineer for inference.",
    });

    assert.ok(job);
    assert.equal(job.company, "(Stealth AI)");
    assert.equal(job.title, "Multiple roles");
    assert.equal(job.category, "ml");
    assert.equal(job.apply_url, "https://stealth.example/jobs");
  });

  it("skips non-AI or single-segment comments", () => {
    assert.equal(
      parseHnComment({ id: 1, author: "a", text: "RailsShop | Backend Engineer | Remote" }),
      null,
    );
    assert.equal(
      parseHnComment({ id: 2, author: "a", text: "Looking for an AI engineering role!" }),
      null,
    );
  });
});
