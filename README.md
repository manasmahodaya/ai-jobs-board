# AI Jobs Board

A job board listing every open role at ~50 top AI companies (OpenAI, Anthropic, Perplexity, ElevenLabs, Databricks and more), plus AI jobs from Hacker News' monthly "Who is hiring?" thread and Remote OK. It refreshes every 6 hours and makes money from **paid featured listings**.

**Running cost: $0.** Every data source is a free public API, GitHub runs the updates and hosts the site for free, and the payment tools only take a cut when you make a sale.

## Run it

```bash
npm install
npm start          # fetch ~6,000 live jobs and build the site into public/
npm run serve      # preview at http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm start` | Fetch all sources and rebuild the site |
| `npm run publish` | Rebuild the site from saved data (no network) |
| `npm run feature -- …` | Add a paid featured listing (see below) |
| `npm run outreach` | Collect "we're hiring" leads into `data/outreach.csv` & `data/outreach.md` |
| `npm test` | Run the tests (no network) |

### Outreach never sends anything

`npm run outreach` only writes draft pitches. Read each one and send it yourself. If you set `OUTREACH_WEBHOOK_URL`, have that automation create drafts, not send emails.

Pitches say "I listed it on…" only when the job is actually on your live board. Before writing them, the script reads `SITE_URL/jobs.json`. A lead that isn't on the board, or any lead when the board can't be read, gets a pitch that makes no listing claim. The `on_board` column shows which case each lead is. `SITE_URL` must be set, so pitches never link to a placeholder address.

## How it's built

```
data/companies.json ─► Greenhouse / Ashby / Lever APIs ─┐
Hacker News "Who is hiring?" (AI posts only) ───────────┼─► normalize + categorize ─► data/jobs.json
Remote OK (AI jobs only) ───────────────────────────────┘                               │
data/featured.json (paid listings) ─────────────────────────────────────────────────────┤
                                                                                         ▼
                public/: home with search, /remote, /categories/*, /companies/*, /post-a-job,
                         jobs.json, feed.xml (RSS), sitemap.xml
```

| File | Purpose |
|---|---|
| `src/sources/ats.js` | Greenhouse, Ashby, Lever careers-page APIs (free, no key) |
| `src/sources/community.js` | Hacker News and Remote OK, filtered to AI roles |
| `src/sources/x.js` + `src/extract.js` | Optional: X API + Claude. Paid, off by default |
| `src/normalize.js` | Common job format, role categories, AI keyword filter |
| `src/store.js` | Replaces each company's jobs on every run, so closed roles disappear; keeps old data if a fetch fails |
| `src/publish/site.js` | Static site generator |
| `src/feature.js` | Command for adding paid listings |
| `.github/workflows/pipeline.yml` | Runs every 6 hours and deploys to GitHub Pages |

**Add a company:** find its careers page. If the URL contains `boards.greenhouse.io/<slug>`, `jobs.ashbyhq.com/<slug>` or `jobs.lever.co/<slug>`, add `{ "name", "source", "slug" }` to `data/companies.json`.

## Go live (free, about 20 minutes)

1. Create a GitHub account and a new **public** repository, and push this folder to it.
2. Go to **Settings → Pages → Source** and choose **GitHub Actions**.
3. Go to **Settings → Secrets and variables → Actions → Variables** and add:
   - `SITE_URL`: `https://<your-username>.github.io/<repo-name>`
   - `CONTACT_EMAIL`: where employers can reach you
4. Open **Actions → pipeline → Run workflow**. Your site will be live at `SITE_URL` within a few minutes and will update every 6 hours after that.

A custom domain (about $10/year) is optional. It's the only thing here you'd ever pay for, and it can wait until you've made your first sale.

## Make money

### 1. Featured listings ($1 for 30 days)
Set these as GitHub Variables (or in `.env` locally):

| Variable | Free tool |
|---|---|
| `POST_JOB_FORM_URL` | [Tally](https://tally.so) or Google Forms. Ask for title, company, location, remote?, salary, apply link and email. |
| `PAYMENT_URL` | Stripe Payment Links, Lemon Squeezy, Gumroad, or Razorpay Payment Pages (India). No monthly fee; they take a percentage of each sale. |
| `FEATURED_PRICE` | Defaults to `$1`. Leave it unset to keep $1, or set it to raise the price once you have traffic. |

When someone pays:

```bash
# A job that's already on the board (copy its id from public/jobs.json):
npm run feature -- --id "ab:openai:1d2b496f-..."

# A new job sent by an employer:
npm run feature -- --company "Acme AI" --title "Senior ML Engineer" --url "https://acme.ai/careers/ml" --location "Berlin" --remote hybrid --salary "€90k–€120k"
```

Commit and push `data/featured.json`; the site rebuilds automatically. Listings expire on their own after 30 days.

### 2. Job alerts newsletter
Create a free [Beehiiv](https://beehiiv.com), Substack or Buttondown newsletter and set `NEWSLETTER_URL`. Send a weekly "Top 20 new AI jobs" email; copying from the RSS feed takes about 15 minutes. Once you have around 1,000 subscribers, sell sponsorships ($50–300 per issue is common for niche newsletters).

### 3. Getting traffic (free)
- Each company and role category has its own page ("Jobs at Cursor", "Remote AI jobs"), which helps you show up in Google searches. Submit `sitemap.xml` in Google Search Console.
- Post a "50 AI companies hiring remotely this week" thread on X, LinkedIn or Reddit each week, linking back to the board.
- Email or DM founders of small AI startups that are hiring: "Your role is already on our board. Want it pinned to the top?" This is how most job boards get their first paying customers.

## Notes
- Hacker News posts are parsed from their usual `Company | Role | Location` first line, so a few come out messy. Remote OK's terms require crediting them and linking back to them as the source, which the site does.
- The X source (`SOURCES=ats,hackernews,remoteok,x`) needs a paid X API key and optionally a Claude API key. Leave it off until the board is earning.
