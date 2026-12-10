// Central configuration. Everything is overridable with environment variables
// (or a .env file) so the same code runs locally and in GitHub Actions.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const envPath = path.join(ROOT, ".env");

if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const env = process.env;
const list = (v, d) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : d);

export const config = {
  rootDir: ROOT,

  // ---------- Sources (all free) ----------
  companiesFile: path.join(ROOT, "data", "companies.json"), // Greenhouse / Ashby / Lever careers boards
  sources: list(env.SOURCES, ["ats", "hackernews", "remoteok"]), // add "x" if you have an X API key

  // Optional: X (paid API) + Claude (paid per use). Off unless keys are set.
  xBearerToken: env.X_BEARER_TOKEN || "",
  xQuery:
    env.X_QUERY ||
    '("we\'re hiring" OR "we are hiring" OR "now hiring" OR "join our team") (AI OR ML OR LLM) (engineer OR researcher OR scientist) -is:retweet -is:reply lang:en',
  xMaxResults: Number(env.X_MAX_RESULTS || 100),
  xMaxPages: Number(env.X_MAX_PAGES || 1),
  aiModel: env.AI_MODEL || "claude-opus-5-5",
  aiBatchSize: Number(env.AI_BATCH_SIZE || 20),
  minConfidence: Number(env.MIN_CONFIDENCE || 0.7),
  communityMaxAgeDays: Number(env.MAX_AGE_DAYS || 45), // HN / X posts expire after this

  // Optional: Bluesky (free App Password) for social "we're hiring" outreach leads.
  bskyIdentifier: env.BSKY_IDENTIFIER || "",
  bskyAppPassword: env.BSKY_APP_PASSWORD || "",
  bskyQueries: list(env.BSKY_QUERIES, ['"we\'re hiring" AI', '"we are hiring" AI', '"now hiring" ML']),

  // ---------- Storage ----------
  jobsFile: path.join(ROOT, "data", "jobs.json"),
  featuredFile: path.join(ROOT, "data", "featured.json"),
  xPostsFile: path.join(ROOT, "data", "x-posts.json"), // hand-picked founder hiring posts from X
  stateFile: path.join(ROOT, "data", "state.json"),
  outreachCsvFile: path.join(ROOT, "data", "outreach.csv"),
  outreachMdFile: path.join(ROOT, "data", "outreach.md"),
  outreachStateFile: path.join(ROOT, "data", "outreach-state.json"),

  // ---------- Site ----------
  siteDir: env.SITE_DIR ? path.resolve(ROOT, env.SITE_DIR) : path.join(ROOT, "public"),
  siteUrl: (env.SITE_URL || "https://example.github.io/ai-jobs").replace(/\/$/, ""), // for sitemap/RSS
  siteName: env.SITE_NAME || "AI Jobs Board",
  siteTagline: env.SITE_TAGLINE || "Every open role at the top AI companies, in one place. Updated every 6 hours.",
  analyticsSnippet: env.ANALYTICS_SNIPPET || "", // e.g. free GoatCounter / Cloudflare Web Analytics <script>

  // ---------- Money ----------
  // Featured listing: employer fills a free form (Tally / Google Forms), then pays via a
  // payment link (Stripe Payment Links, Lemon Squeezy, Gumroad, Razorpay Payment Pages).
  // None of these cost anything until you make a sale.
  featuredPrice: env.FEATURED_PRICE || "$1",
  featuredDays: Number(env.FEATURED_DAYS || 30),
  postJobFormUrl: env.POST_JOB_FORM_URL || "",
  paymentUrl: env.PAYMENT_URL || "",
  newsletterUrl: env.NEWSLETTER_URL || "", // free tier: Beehiiv, Substack, Buttondown
  contactEmail: env.CONTACT_EMAIL || "",

  // Optional no-code mirrors
  airtableToken: env.AIRTABLE_TOKEN || "",
  airtableBaseId: env.AIRTABLE_BASE_ID || "",
  airtableTable: env.AIRTABLE_TABLE || "Jobs",
  webhookUrl: env.WEBHOOK_URL || "",
  outreachWebhookUrl: env.OUTREACH_WEBHOOK_URL || "",
};
