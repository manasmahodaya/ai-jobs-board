// Free, public, no-key job APIs used by company careers pages.
// Each returns normalized jobs (see normalize.js) for one company.
import { makeJob } from "../normalize.js";
import { fetchJson } from "./http.js";

const UA = { "User-Agent": "ai-jobs-board/1.0 (+job aggregator)" };
const getJson = (url) => fetchJson(url, UA);

function workMode(wt, loc = "", isRemote = false) {
  const mode = (wt || "").toLowerCase();
  if (isRemote || mode === "remote" || /\bremote\b/i.test(loc)) return "remote";
  if (mode === "hybrid" || /\bhybrid\b/i.test(loc)) return "hybrid";
  if (mode === "onsite" || /\b(onsite|on-site)\b/i.test(loc)) return "onsite";
  return loc.trim() ? "onsite" : "unspecified";
}

// https://developers.greenhouse.io/job-board.html
export async function greenhouse(company) {
  const body = await getJson(`https://boards-api.greenhouse.io/v1/boards/${company.slug}/jobs`);
  return (body.jobs || []).map((j) => {
    const loc = j.location?.name || "";
    return makeJob({
      id: `gh:${company.slug}:${j.id}`,
      source: "greenhouse",
      company: company.name,
      title: j.title,
      location: loc,
      remote: workMode("", loc),
      apply_url: j.absolute_url,
      posted_at: j.first_published || j.updated_at,
    });
  });
}

// https://developers.ashbyhq.com/docs/public-job-posting-api
export async function ashby(company) {
  const body = await getJson(
    `https://api.ashbyhq.com/posting-api/job-board/${company.slug}?includeCompensation=true`,
  );
  return (body.jobs || [])
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const loc = [j.location, ...(j.secondaryLocations || []).map((s) => s.location)].filter(Boolean).join(" • ");
      return makeJob({
        id: `ab:${company.slug}:${j.id}`,
        source: "ashby",
        company: company.name,
        title: j.title,
        team: j.department || j.team,
        location: loc,
        remote: workMode(j.workplaceType, loc, j.isRemote),
        employment_type: { FullTime: "full-time", PartTime: "part-time", Contract: "contract", Intern: "internship" }[j.employmentType],
        salary: j.compensation?.scrapeableCompensationSalarySummary || j.compensation?.compensationTierSummary || null,
        apply_url: j.jobUrl || j.applyUrl,
        posted_at: j.publishedAt,
      });
    });
}

// https://github.com/lever/postings-api
export async function lever(company) {
  const body = await getJson(`https://api.lever.co/v0/postings/${company.slug}?mode=json`);
  return (Array.isArray(body) ? body : []).map((j) => {
    const loc = j.categories?.allLocations?.join(" • ") || j.categories?.location || "";
    const sr = j.salaryRange;
    const salary = sr && sr.min != null && sr.max != null
      ? `${sr.currency || ""} ${sr.min}–${sr.max}`.trim()
      : null;
    return makeJob({
      id: `lv:${company.slug}:${j.id}`,
      source: "lever",
      company: company.name,
      title: j.text,
      team: j.categories?.team,
      location: loc,
      remote: workMode(j.workplaceType, loc),
      employment_type: (j.categories?.commitment || "").toLowerCase().includes("intern") ? "internship" : undefined,
      salary,
      apply_url: j.hostedUrl,
      posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null,
    });
  });
}

export const ATS = { greenhouse, ashby, lever };
