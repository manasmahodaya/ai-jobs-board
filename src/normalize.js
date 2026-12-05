// One job shape for every source, plus category/niche classification.
import crypto from "node:crypto";

export const CATEGORIES = [
  // Order matters: first match wins.
  ["security", "Security", /\b(security|trust & safety|trust and safety|infosec|appsec)\b/i],
  ["gtm", "Sales & GTM", /\b(sales|account (executive|manager|director)|solutions? (engineer|architect|consultant)|customer (success|support)|technical support|marketing|growth|partnerships?|revenue|go-to-market|gtm|business development|sdr|bdr|developer relations|devrel|evangelist)\b/i],
  ["research", "Research", /\bresearch(er)?\b|(?<!data )\bscientist\b/i],
  // Specific ML/AI engineering terms (avoid bare "ai"/"model" hijacking PM, Design, Infra, or SWE titles).
  ["ml", "ML & AI Engineering", /\b(machine learning|ml|llms?|applied ai|deep learning|inference|training|genai|generative ai|nlp|computer vision|perception|ai engineer|ai\/ml|mlops)\b/i],
  ["data", "Data", /\bdata\b|\banalytics?\b|\banalyst\b|data scientist/i],
  ["infra", "Infrastructure", /\b(infrastructure|infra|devops|sre|reliability|platform|cloud|network|datacenter|data center|hpc|kernel|systems|hardware|gpu|silicon|firmware)\b/i],
  ["engineering", "Software Engineering", /\b(engineer|engineering|developer|swe|software|front[- ]?end|back[- ]?end|full[- ]?stack|mobile|ios|android|architect)\b/i],
  ["design", "Design", /\b(design|designer|ux|ui|brand|creative)\b/i],
  ["product", "Product", /\b(product manager|product lead|head of product|product)\b/i],
];
export const OTHER = ["other", "Operations & Other"];

const FALLBACK_CATEGORIES = [
  ["gtm", /\b(support|community)\b/i],
  ["ml", /\b(ai|model)\b/i],
];

export function categorize(title, team = "") {
  for (const [slug, , re] of CATEGORIES) if (re.test(title)) return slug;
  for (const [slug, re] of FALLBACK_CATEGORIES) if (re.test(title)) return slug;
  // Fall back to the team/department name when the title is ambiguous.
  for (const [slug, , re] of CATEGORIES) if (team && re.test(team)) return slug;
  for (const [slug, re] of FALLBACK_CATEGORIES) if (team && re.test(team)) return slug;
  return OTHER[0];
}

export const categoryName = (slug) =>
  (CATEGORIES.find((c) => c[0] === slug) || OTHER)[1];

// For community sources (HN, Remote OK, X) that are not AI-specific.
const NICHE = /\b(ai|a\.i\.|ml|llms?|machine learning|deep learning|genai|generative|nlp|computer vision|rag|pytorch|transformers?|foundation models?|inference)\b/i;
export const isNicheMatch = (text) => NICHE.test(text);
// Stricter: AI must appear in the headline line (e.g. "Company | Role | Location"), not just the body.
export const isHeadlineMatch = (text) => NICHE.test(String(text || "").split("\n")[0].slice(0, 200));

export const slugify = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

function companySlug(name) {
  const raw = String(name || "").trim();
  const slug = slugify(raw);
  if (slug) return slug;
  if (!raw) return "company";
  return `co-${crypto.createHash("sha1").update(raw).digest("hex").slice(0, 8)}`;
}

export function extractEmail(text) {
  const m = String(text || "").match(/\b([a-z0-9._%+-]+)\s*(?:@|\[at\]|\(at\))\s*([a-z0-9.-]+\.[a-z]{2,})\b/i);
  if (!m) return null;
  const email = `${m[1]}@${m[2]}`.toLowerCase();
  if (/\.(png|jpg|jpeg|gif|svg|webp)$/i.test(email)) return null;
  return email;
}

export function makeJob(j) {
  const posted = j.posted_at && !isNaN(new Date(j.posted_at)) ? new Date(j.posted_at).toISOString() : new Date().toISOString();
  return {
    id: j.id,
    source: j.source,
    company: (j.company || "").trim(),
    company_slug: companySlug(j.company),
    title: (j.title || "").trim().replace(/\s+/g, " "),
    category: j.category || categorize(j.title || "", j.team || ""),
    location: (j.location || "").trim(),
    remote: j.remote || "unspecified",
    employment_type: j.employment_type || "unspecified",
    salary: j.salary || null,
    apply_url: j.apply_url,
    source_url: j.source_url || null,
    contact_email: j.contact_email || null,
    contact_handle: j.contact_handle || null,
    posted_at: posted,
    tags: j.tags || [],
    summary: j.summary || null,
    featured: Boolean(j.featured),
    expires_at: j.expires_at || null,
  };
}
