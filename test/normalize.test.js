import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { categorize, isNicheMatch, makeJob, slugify } from "../src/normalize.js";

describe("categorize", () => {
  it("keeps non-ML AI roles in their functional category", () => {
    assert.equal(categorize("AI Product Manager"), "product");
    assert.equal(categorize("Senior Product Designer, AI"), "design");
    assert.equal(categorize("AI Infrastructure Engineer"), "infra");
    assert.equal(categorize("AI Data Analyst"), "data");
    assert.equal(categorize("Full-Stack Engineer, AI"), "engineering");
  });

  it("classifies ML, Research, Data, Security, and GTM accurately", () => {
    assert.equal(categorize("Senior AI Engineer"), "ml");
    assert.equal(categorize("Applied AI Engineer"), "ml");
    assert.equal(categorize("LLM Inference Engineer"), "ml");
    assert.equal(categorize("ML Engineer, Decision Support"), "ml");
    assert.equal(categorize("Research Scientist"), "research");
    assert.equal(categorize("AI Researcher"), "research");
    assert.equal(categorize("Data Scientist"), "data");
    assert.equal(categorize("Trust & Safety Lead"), "security");
    assert.equal(categorize("Solutions Engineer"), "gtm");
    assert.equal(categorize("Technical Support Engineer"), "gtm");
    assert.equal(categorize("Community Manager"), "gtm");
    assert.equal(categorize("Head of AI"), "ml");
  });

  it("falls back to team and then other", () => {
    assert.equal(categorize("Member of Technical Staff", "Inference"), "ml");
    assert.equal(categorize("Recruiting Coordinator", "People"), "other");
  });
});

describe("slugify and makeJob", () => {
  it("normalizes diacritics and hashes non-ASCII company names", () => {
    assert.equal(slugify("Café AI"), "cafe-ai");
    const jp = makeJob({ id: "1", source: "direct", company: "東京ラボ", title: "ML Engineer", apply_url: "https://example.com" });
    const th = makeJob({ id: "2", source: "direct", company: "บริษัท", title: "ML Engineer", apply_url: "https://example.com" });
    assert.match(jp.company_slug, /^co-[0-9a-f]{8}$/);
    assert.match(th.company_slug, /^co-[0-9a-f]{8}$/);
    assert.notEqual(jp.company_slug, th.company_slug);
  });

  it("collapses whitespace in titles and guards invalid dates", () => {
    const job = makeJob({
      id: "1",
      source: "direct",
      company: " Acme ",
      title: "  Senior\n  ML   Engineer ",
      apply_url: "https://acme.ai/jobs/1",
      posted_at: "not-a-date",
    });
    assert.equal(job.company, "Acme");
    assert.equal(job.title, "Senior ML Engineer");
    assert.ok(!Number.isNaN(Date.parse(job.posted_at)));
  });

  it("matches AI niche keywords", () => {
    assert.equal(isNicheMatch("Building RAG agents with PyTorch"), true);
    assert.equal(isNicheMatch("Senior Ruby on Rails Developer"), false);
  });
});
