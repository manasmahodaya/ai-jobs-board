// Free community sources, filtered to the board's niche (AI/ML).
import { makeJob, isNicheMatch } from "../normalize.js";
import { fetchJson } from "./http.js";

const UA = { "User-Agent": "Mozilla/5.0 (compatible; ai-jobs-board/1.0)" };

export function parseHnComment(c) {
  if (!c?.text || !c?.author) return null;
  const text = htmlToText(c.text);
  if (!isNicheMatch(text)) return null;

  const firstLine = text.split("\n")[0];
  const parts = firstLine.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return null; // not in the standard format; skip rather than guess

  const company = (parts[0].replace(/\(.*?\)/g, "").trim() || parts[0].trim()).slice(0, 60);
  const roleish = parts.find((p, i) => i > 0 && /engineer|developer|scientist|research|designer|manager|lead|head|founding|ml|ai|data/i.test(p));
  const location = parts.find((p, i) => i > 0 && p !== roleish && !/remote|onsite|on-site|hybrid|full[- ]?time|part[- ]?time|contract|https?:|\$|€|£|visa/i.test(p) && p.length < 60);
  const url = text.match(/https?:\/\/[^\s)>\]]+/)?.[0]?.replace(/[.,;:!?]+$/, "");

  return makeJob({
    id: `hn:${c.id}`,
    source: "hackernews",
    company,
    title: (roleish || "Multiple roles").slice(0, 100),
    team: roleish ? "" : text,
    location: location || "",
    remote: /\bremote\b/i.test(firstLine) ? "remote" : /\bhybrid\b/i.test(firstLine) ? "hybrid" : /onsite|on-site|in office/i.test(firstLine) ? "onsite" : "unspecified",
    salary: firstLine.match(/[$€£]\s?\d[\d,.]*\s?[kK]?(?:\s?[-–]\s?[$€£]?\d[\d,.]*\s?[kK]?)?/)?.[0] || null,
    apply_url: url || `https://news.ycombinator.com/item?id=${c.id}`,
    source_url: `https://news.ycombinator.com/item?id=${c.id}`,
    posted_at: c.created_at,
    summary: text.slice(0, 600),
  });
}

// ---- Hacker News "Ask HN: Who is hiring?" (monthly) via the free Algolia API ----
// Top-level comments usually start with "Company | Role | Location | REMOTE | ...".
export async function hackerNews() {
  const search = await fetchJson("https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10", UA);
  const story = (search?.hits || []).find((h) => /who is hiring/i.test(h.title));
  if (!story) return [];

  const thread = await fetchJson(`https://hn.algolia.com/api/v1/items/${story.objectID}`, UA);
  return (thread?.children || []).map(parseHnComment).filter(Boolean);
}

function htmlToText(html) {
  return html
    .replace(/<p>/gi, "\n")
    .replace(/<a [^>]*href=["']([^"']+)["'][^>]*>.*?<\/a>/gi, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&ndash;|&#8211;/gi, "–")
    .replace(/&mdash;|&#8212;/gi, "—")
    .replace(/&quot;/gi, '"')
    .replace(/&gt;/gi, ">")
    .replace(/&lt;/gi, "<")
    .replace(/&amp;/gi, "&")
    .trim();
}

// ---- Remote OK (free API) ----
// Their terms: credit "Remote OK" as the source and link back to their job URL
// (a followed link, no rel=nofollow). The site does both for these jobs.
export async function remoteOk() {
  const data = await fetchJson("https://remoteok.com/api", UA);
  return (Array.isArray(data) ? data : [])
    .filter((j) => j.id && j.position)
    .filter((j) => isNicheMatch(`${j.position} ${(j.tags || []).join(" ")}`))
    .map((j) =>
      makeJob({
        id: `rok:${j.id}`,
        source: "remoteok",
        company: j.company,
        title: j.position,
        location: j.location || "Remote",
        remote: "remote",
        salary: j.salary_min && j.salary_max ? `$${Math.round(j.salary_min / 1000)}k–$${Math.round(j.salary_max / 1000)}k` : null,
        apply_url: j.url, // must link back to Remote OK
        posted_at: j.date,
        tags: (j.tags || []).slice(0, 5),
      }),
    );
}
