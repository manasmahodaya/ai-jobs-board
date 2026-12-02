// One job shape for every source, plus category/niche classification.

export const CATEGORIES = [
  // Order matters: first match wins.
  ["security", "Security", /\bsecurity|trust & safety|trust and safety\b/i],
  ["gtm", "Sales & GTM", /\b(sales|account (executive|manager|director)|solutions? (engineer|architect|consultant)|customer|success|marketing|growth|partnerships?|revenue|go-to-market|gtm|business development|sdr|bdr|support|community|developer relations|devrel|evangelist)\b/i],
  ["research", "Research", /\bresearch\b|(?<!data )\bscientist\b/i],
  ["ml", "ML & AI Engineering", /\b(machine learning|ml|ai|llm|applied ai|deep learning|inference|training|model|genai|nlp|computer vision|perception)\b/i],
  ["data", "Data", /\bdata\b|\banalytics?\b|\banalyst\b|data scientist/i],
  ["infra", "Infrastructure", /\b(infrastructure|infra|devops|sre|reliability|platform|cloud|network|datacenter|data center|hpc|kernel|systems|hardware|gpu|silicon|firmware)\b/i],
  ["engineering", "Software Engineering", /\b(engineer|engineering|developer|swe|software|front[- ]?end|back[- ]?end|full[- ]?stack|mobile|ios|android|architect)\b/i],
  ["design", "Design", /\b(design|designer|ux|ui|brand|creative)\b/i],
  ["product", "Product", /\b(product manager|product lead|head of product|product)\b/i],
];
export const OTHER = ["other", "Operations & Other"];

export function categorize(title, team = "") {
  for (const [slug, , re] of CATEGORIES) if (re.test(title)) return slug;
  // Fall back to the team/department name when the title is ambiguous.
  for (const [slug, , re] of CATEGORIES) if (team && re.test(team)) return slug;
  return OTHER[0];
}

export const categoryName = (slug) =>
  (CATEGORIES.find((c) => c[0] === slug) || OTHER)[1];

// For community sources (HN, Remote OK, X) that are not AI-specific.
const NICHE = /\b(ai|a\.i\.|ml|llms?|machine learning|deep learning|genai|generative|nlp|computer vision|agents?|rag|pytorch|transformers?|foundation models?|inference)\b/i;
export const isNicheMatch = (text) => NICHE.test(text);

export const slugify = (s) =>
  String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export function makeJob(j) {
  const posted = j.posted_at && !isNaN(new Date(j.posted_at)) ? new Date(j.posted_at).toISOString() : new Date().toISOString();
  return {
    id: j.id,
    source: j.source,
    company: (j.company || "").trim(),
    company_slug: slugify(j.company) || "company",
    title: (j.title || "").trim().replace(/\s+/g, " "),
    category: j.category || categorize(j.title || "", j.team || ""),
    location: (j.location || "").trim(),
    remote: j.remote || "unspecified",
    employment_type: j.employment_type || "unspecified",
    salary: j.salary || null,
    apply_url: j.apply_url,
    source_url: j.source_url || null,
    posted_at: posted,
    tags: j.tags || [],
    summary: j.summary || null,
    featured: Boolean(j.featured),
    expires_at: j.expires_at || null,
  };
}
