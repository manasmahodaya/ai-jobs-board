// Static site generator. Output is plain HTML/CSS/JS in public/, hostable for free on
// GitHub Pages, Netlify, Vercel or Cloudflare Pages. All links are relative, so it works
// at a domain root or under a sub-path (e.g. username.github.io/ai-jobs/).
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { CATEGORIES, OTHER, categoryName } from "../normalize.js";
import { embedPage, founderItems, widgetPageBody, widgetScript } from "./widget.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "#");
const DAY = 86_400_000;

function ago(iso) {
  const d = (Date.now() - new Date(iso).getTime()) / DAY;
  if (d < 1) return "today";
  if (d < 2) return "1d";
  if (d < 30) return `${Math.floor(d)}d`;
  if (d < 365) return `${Math.floor(d / 30)}mo`;
  return `${Math.floor(d / 365)}y`;
}

const SOURCE_LABEL = { remoteok: "Remote OK", hackernews: "Hacker News", x: "X" };
const REMOTE_LABEL = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };

// rel: Remote OK requires a followed link back; everything else is nofollow.
const relFor = (j) => (j.source === "remoteok" ? "noopener" : "noopener nofollow");

function row(j, p) {
  const meta = [
    j.location && `<span>${esc(j.location.length > 70 ? j.location.slice(0, 67) + "…" : j.location)}</span>`,
    REMOTE_LABEL[j.remote] && `<span class="pill ${j.remote}">${REMOTE_LABEL[j.remote]}</span>`,
    j.salary && `<span class="pill">${esc(j.salary)}</span>`,
    SOURCE_LABEL[j.source] && `<span class="via">via ${SOURCE_LABEL[j.source]}</span>`,
  ].filter(Boolean).join("");
  return `<li class="job${j.featured ? " featured" : ""}">
  <div class="job-main">
    <a class="job-title" href="${safeUrl(j.apply_url)}" target="_blank" rel="${relFor(j)}">${esc(j.title)}</a>
    <div class="job-co"><a href="${p}companies/${esc(j.company_slug)}/">${esc(j.company)}</a> · <a class="cat" href="${p}categories/${esc(j.category)}/">${esc(categoryName(j.category))}</a>${j.featured ? ' <span class="badge">Featured</span>' : ""}</div>
    ${meta ? `<div class="job-meta">${meta}</div>` : ""}
  </div>
  <div class="job-side"><span class="age">${ago(j.posted_at)}</span><a class="apply" href="${safeUrl(j.apply_url)}" target="_blank" rel="${relFor(j)}">Apply</a></div>
</li>`;
}

const CSS = `
:root{--bg:#fafaf8;--card:#fff;--ink:#14161b;--muted:#646a78;--line:#e6e6e1;--accent:#4f46e5;--accent-ink:#fff;--soft:#f0f0ff;--gold:#fff8e6;--gold-line:#f1d48a;--gold-ink:#3b2f0b;--pill:#f1f2f5}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0e1014;--card:#161920;--ink:#e9eaee;--muted:#959cab;--line:#262a33;--accent:#8b85ff;--accent-ink:#0e1014;--soft:#1c1d33;--gold:#241f12;--gold-line:#5c4a1c;--gold-ink:#fef3c7;--pill:#20242d}}
:root[data-theme=dark]{--bg:#0e1014;--card:#161920;--ink:#e9eaee;--muted:#959cab;--line:#262a33;--accent:#8b85ff;--accent-ink:#0e1014;--soft:#1c1d33;--gold:#241f12;--gold-line:#5c4a1c;--gold-ink:#fef3c7;--pill:#20242d}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:inherit}.wrap{max-width:900px;margin:0 auto;padding:0 16px}
nav{display:flex;align-items:center;gap:16px;padding:18px 0;flex-wrap:wrap}
nav .brand{font-weight:700;text-decoration:none;font-size:17px;margin-right:auto}
nav a{text-decoration:none;color:var(--muted)}@media (max-width:480px){nav .opt{display:none}}nav a:hover{color:var(--ink)}
.btn{display:inline-block;background:var(--accent);color:var(--accent-ink)!important;text-decoration:none;font-weight:600;padding:9px 16px;border-radius:10px;border:0;cursor:pointer;font-size:14px}
.btn.ghost{background:transparent;color:var(--ink)!important;border:1px solid var(--line)}
.hero{padding:36px 0 18px}.hero h1{font-size:clamp(30px,5.5vw,46px);line-height:1.1;letter-spacing:-.025em;margin:0 0 10px}
.hero p{color:var(--muted);font-size:17px;margin:0 0 18px;max-width:620px}
.stats{display:flex;gap:22px;flex-wrap:wrap;color:var(--muted);font-size:14px;margin:4px 0 0}.stats b{color:var(--ink);font-size:18px;display:block}
.cta-row{display:flex;gap:10px;flex-wrap:wrap}
h2.sec{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:28px 0 8px}
.bar{display:grid;grid-template-columns:1fr repeat(2,minmax(0,170px));gap:8px;position:sticky;top:0;background:var(--bg);padding:12px 0;z-index:2}
@media (max-width:640px){.bar{grid-template-columns:1fr 1fr}.bar input{grid-column:1/-1}}
.bar input,.bar select{font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);min-width:0;width:100%}
.count{color:var(--muted);font-size:13px;margin:4px 0 8px}
ul.jobs{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:14px;background:var(--card);overflow:hidden}
.job{display:flex;gap:12px;justify-content:space-between;padding:14px 16px;border-top:1px solid var(--line)}.job:first-child{border-top:0}
.job.featured{background:var(--gold);box-shadow:inset 3px 0 0 var(--gold-line)}
.job-main{min-width:0}.job-title{font-weight:600;text-decoration:none;font-size:16px}.job-title:hover{text-decoration:underline}
.job-co{color:var(--ink);margin-top:2px}.job-co a{text-decoration:none}.job-co a:hover{text-decoration:underline}.job-co .cat{color:var(--muted)}
.job-meta{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;color:var(--muted);font-size:13px;margin-top:6px}
.pill{background:var(--pill);border-radius:999px;padding:1px 9px;color:var(--ink)}.pill.remote{background:var(--soft);color:var(--accent)}
.via{font-style:italic}.badge{background:var(--gold-line);color:var(--gold-ink);border-radius:6px;font-size:11px;font-weight:700;padding:1px 6px;text-transform:uppercase;letter-spacing:.04em}
.job-side{display:flex;flex-direction:column;align-items:flex-end;gap:8px;flex:none}.age{color:var(--muted);font-size:13px}
.apply{font-size:13px;font-weight:600;text-decoration:none;border:1px solid var(--line);border-radius:8px;padding:4px 10px}.apply:hover{border-color:var(--accent);color:var(--accent)}
.more{display:block;margin:14px auto 0}
.box{background:var(--soft);border-radius:16px;padding:22px;margin:30px 0;display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.box h3{margin:0 0 4px;font-size:18px}.box p{margin:0;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;padding:0;list-style:none}
.grid a{display:flex;justify-content:space-between;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;text-decoration:none}.grid a:hover{border-color:var(--accent)}.grid span{color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 0}.chips a{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:5px 12px;text-decoration:none;font-size:14px}.chips a:hover{border-color:var(--accent)}
.prose{max-width:640px}.prose h2{margin-top:34px}.price{font-size:44px;font-weight:800;letter-spacing:-.02em}
.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin:20px 0}
.plan{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:22px}.plan.hi{border:2px solid var(--accent)}
.plan ul{padding-left:18px;color:var(--muted)}.steps li{margin:8px 0}
footer{color:var(--muted);font-size:13px;padding:40px 0 50px;margin-top:40px;border-top:1px solid var(--line);display:flex;gap:16px;flex-wrap:wrap;justify-content:space-between}
footer a{color:var(--muted)}
.empty{padding:30px;text-align:center;color:var(--muted)}
`;

function layout({ title, description, depth = 0, body, canonical = "" }) {
  const p = "../".repeat(depth);
  const fullTitle = title ? `${title} · ${config.siteName}` : `${config.siteName}: ${config.siteTagline}`;
  const hasCover = fs.existsSync(path.join(config.rootDir, "static", "listing-cover.png"));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description || config.siteTagline)}">
<link rel="canonical" href="${esc(config.siteUrl + "/" + canonical)}">
<link rel="alternate" type="application/rss+xml" title="${esc(config.siteName)}" href="${p}feed.xml">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description || config.siteTagline)}">
<meta property="og:type" content="website">
${hasCover ? `<meta property="og:image" content="${esc(config.siteUrl)}/listing-cover.png">\n` : ""}<style>${CSS}</style>
${config.analyticsSnippet}
</head>
<body>
<div class="wrap">
<nav>
  <a class="brand" href="${p}./">${esc(config.siteName)}</a>
  <a href="${p}remote/">Remote</a>
  <a href="${p}india/">India</a>
  <a href="${p}non-tech/">Non-tech</a>
  <a href="${p}companies/">Companies</a>
  ${config.newsletterUrl ? `<a href="${safeUrl(config.newsletterUrl)}" target="_blank" rel="noopener">Job alerts</a>` : `<a class="opt" href="${p}feed.xml">RSS</a>`}
  <a class="btn" href="${p}post-a-job/">Post a job</a>
</nav>
${body}
<footer>
  <span>© ${new Date().getFullYear()} ${esc(config.siteName)} · Jobs are collected from public company careers pages, Hacker News and Remote OK. Always apply on the employer's site.</span>
  <span><a href="${p}post-a-job/">Advertise</a> · <a href="${p}widget/">Free widget</a> · <a href="${p}feed.xml">RSS</a>${config.contactEmail ? ` · <a href="mailto:${esc(config.contactEmail)}">Contact</a>` : ""}</span>
</footer>
</div>
</body>
</html>`;
}

function postJobBox(p) {
  return `<div class="box"><div><h3>Hiring AI talent?</h3><p>Pin your role to the top of every page for ${config.featuredDays} days for ${esc(config.featuredPrice)}.</p></div><a class="btn" href="${p}post-a-job/">Post a job</a></div>`;
}

function listPage({ title, heading, intro, jobs, depth, canonical }) {
  const p = "../".repeat(depth);
  const body = `
<section class="hero"><h1>${esc(heading)}</h1><p>${esc(intro)}</p></section>
<p class="count">${jobs.length} open role${jobs.length === 1 ? "" : "s"}</p>
${jobs.length ? `<ul class="jobs">${jobs.map((j) => row(j, p)).join("")}</ul>` : '<p class="empty">No open roles right now. Check back soon.</p>'}
${postJobBox(p)}`;
  return layout({ title, description: intro, depth, body, canonical });
}

function write(dir, file, content) {
  const full = path.join(config.siteDir, dir);
  fs.mkdirSync(full, { recursive: true });
  fs.writeFileSync(path.join(full, file), content);
}

const groupBy = (arr, key) => arr.reduce((m, x) => (m.get(x[key])?.push(x) ?? m.set(x[key], [x]), m), new Map());

function disambiguateSlugs(rawJobs) {
  const slugOwners = new Map();
  const resolved = new Map();
  return rawJobs.map((j) => {
    const base = j.company_slug || "company";
    const coKey = `${base}\0${j.company.toLowerCase()}`;
    if (!resolved.has(coKey)) {
      let slug = base;
      let n = 2;
      while (slugOwners.has(slug)) slug = `${base}-${n++}`;
      slugOwners.set(slug, coKey);
      resolved.set(coKey, slug);
    }
    const slug = resolved.get(coKey);
    return slug === j.company_slug ? j : { ...j, company_slug: slug };
  });
}

export function buildSite(rawJobs) {
  const jobs = disambiguateSlugs(rawJobs);
  // Clean old generated pages (only the folders this generator owns).
  for (const d of ["companies", "categories", "remote", "india", "non-tech", "post-a-job", "widget"]) {
    fs.rmSync(path.join(config.siteDir, d), { recursive: true, force: true });
  }

  const featured = jobs.filter((j) => j.featured);
  const regular = jobs.filter((j) => !j.featured);
  const companies = [...groupBy(jobs, "company_slug")].map(([slug, js]) => ({ slug, name: js[0].company, jobs: js }))
    .sort((a, b) => b.jobs.length - a.jobs.length);
  const cats = [...CATEGORIES.map((c) => [c[0], c[1]]), OTHER].map(([slug, name]) => ({ slug, name, jobs: jobs.filter((j) => j.category === slug) }))
    .filter((c) => c.jobs.length);
  const remoteJobs = jobs.filter((j) => j.remote === "remote");
  const newThisWeek = jobs.filter((j) => Date.now() - new Date(j.posted_at) < 7 * DAY).length;
  const pages = [""];

  // ---------- Home ----------
  const INITIAL = 50;
  const home = `
<section class="hero">
  <h1>${esc(config.siteName)}</h1>
  <p>${esc(config.siteTagline)}</p>
  <div class="cta-row">
    ${config.newsletterUrl ? `<a class="btn" href="${safeUrl(config.newsletterUrl)}" target="_blank" rel="noopener">Get new jobs by email</a>` : ""}
    <a class="btn ghost" href="post-a-job/">Hiring? Post a job</a>
  </div>
  <div class="stats" style="margin-top:22px"><div><b>${jobs.length.toLocaleString("en-US")}</b>open roles</div><div><b>${companies.length}</b>companies</div><div><b>${remoteJobs.length.toLocaleString("en-US")}</b>remote</div><div><b>${newThisWeek.toLocaleString("en-US")}</b>new this week</div></div>
</section>
${featured.length ? `<h2 class="sec">Featured</h2><ul class="jobs">${featured.map((j) => row(j, "")).join("")}</ul>` : ""}
<h2 class="sec">Browse by role</h2>
<div class="chips">${cats.map((c) => `<a href="categories/${c.slug}/">${esc(c.name)} <span style="color:var(--muted)">${c.jobs.length}</span></a>`).join("")}</div>
<h2 class="sec">All jobs</h2>
<div class="bar">
  <input id="q" type="search" placeholder="Search title, company, location…" aria-label="Search jobs">
  <select id="cat" aria-label="Role"><option value="">All roles</option>${cats.map((c) => `<option value="${c.slug}">${esc(c.name)}</option>`).join("")}</select>
  <select id="rem" aria-label="Work mode"><option value="">Any location</option><option value="remote">Remote only</option><option value="hybrid">Hybrid</option><option value="onsite">On-site</option></select>
</div>
<p class="count" id="count">${regular.length.toLocaleString("en-US")} roles</p>
<ul class="jobs" id="list">${regular.slice(0, INITIAL).map((j) => row(j, "")).join("")}</ul>
<button class="btn ghost more" id="more"${regular.length > INITIAL ? "" : " hidden"}>Show more</button>
<noscript><p class="count">Browse <a href="companies/">by company</a> or <a href="categories/engineering/">by role</a> to see every job.</p></noscript>
${postJobBox("")}
<script>
(()=>{const PAGE=${INITIAL};let all=null,shown=PAGE,rows=[];
const $=id=>document.getElementById(id),q=$("q"),cat=$("cat"),rem=$("rem"),list=$("list"),count=$("count"),more=$("more");
const CN=${JSON.stringify(Object.fromEntries([...CATEGORIES.map((c) => [c[0], c[1]]), OTHER]))},RL={remote:"Remote",hybrid:"Hybrid",onsite:"On-site"},SL={remoteok:"Remote OK",hackernews:"Hacker News",x:"X"};
const e=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const u=s=>/^https?:\\/\\//i.test(s||"")?e(s):"#";
const ago=iso=>{const d=(Date.now()-new Date(iso))/864e5;return d<1?"today":d<2?"1d":d<30?Math.floor(d)+"d":d<365?Math.floor(d/30)+"mo":Math.floor(d/365)+"y"};
const row=j=>{const rel=j.source==="remoteok"?"noopener":"noopener nofollow";const loc=j.location&&j.location.length>70?j.location.slice(0,67)+"…":j.location;
const m=[loc&&"<span>"+e(loc)+"</span>",RL[j.remote]&&'<span class="pill '+j.remote+'">'+RL[j.remote]+"</span>",j.salary&&'<span class="pill">'+e(j.salary)+"</span>",SL[j.source]&&'<span class="via">via '+SL[j.source]+"</span>"].filter(Boolean).join("");
return '<li class="job"><div class="job-main"><a class="job-title" href="'+u(j.apply_url)+'" target="_blank" rel="'+rel+'">'+e(j.title)+'</a><div class="job-co"><a href="companies/'+e(j.company_slug)+'/">'+e(j.company)+'</a> · <a class="cat" href="categories/'+e(j.category)+'/">'+e(CN[j.category])+"</a></div>"+(m?'<div class="job-meta">'+m+"</div>":"")+'</div><div class="job-side"><span class="age">'+ago(j.posted_at)+'</span><a class="apply" href="'+u(j.apply_url)+'" target="_blank" rel="'+rel+'">Apply</a></div></li>'};
function filter(){const s=q.value.trim().toLowerCase(),c=cat.value,r=rem.value;
rows=all.filter(j=>!j.featured&&(!c||j.category===c)&&(!r||j.remote===r)&&(!s||(j.title+" "+j.company+" "+j.location).toLowerCase().includes(s)));render()}
function render(){list.innerHTML=rows.slice(0,shown).map(row).join("")||'<li class="empty">No roles match. Try a broader search.</li>';
count.textContent=rows.length.toLocaleString("en-US")+" role"+(rows.length===1?"":"s");more.hidden=rows.length<=shown}
async function load(){if(!all){all=await (await fetch("jobs.json")).json()}}
async function onFilter(){await load();shown=PAGE;filter()}
[q,cat,rem].forEach(el=>el.addEventListener("input",onFilter));
more.addEventListener("click",async()=>{await load();if(!rows.length)filter();shown+=PAGE;render()});
const h=new URLSearchParams(location.search);if(h.get("q")||h.get("cat")||h.get("rem")){if(h.get("q"))q.value=h.get("q");if(h.get("cat"))cat.value=h.get("cat");if(h.get("rem"))rem.value=h.get("rem");onFilter()}
})();
</script>`;
  write("", "index.html", layout({ body: home, canonical: "" }));

  // ---------- Remote ----------
  write("remote", "index.html", listPage({
    title: "Remote AI jobs",
    heading: "Remote jobs at AI companies",
    intro: `${remoteJobs.length} remote roles at ${new Set(remoteJobs.map((j) => j.company)).size} AI companies, updated every 6 hours.`,
    jobs: remoteJobs, depth: 1, canonical: "remote/",
  }));
  pages.push("remote/");

  // ---------- Categories ----------
  for (const c of cats) {
    write(`categories/${c.slug}`, "index.html", listPage({
      title: `${c.name} jobs at AI companies`,
      heading: `${c.name} jobs`,
      intro: `${c.jobs.length} open ${c.name.toLowerCase()} roles at AI companies, including ${c.jobs.filter((j) => j.remote === "remote").length} remote.`,
      jobs: c.jobs, depth: 2, canonical: `categories/${c.slug}/`,
    }));
    pages.push(`categories/${c.slug}/`);
  }

  // ---------- Companies ----------
  for (const co of companies) {
    write(`companies/${co.slug}`, "index.html", listPage({
      title: `${co.name} jobs`,
      heading: `Jobs at ${co.name}`,
      intro: `${co.jobs.length} open role${co.jobs.length === 1 ? "" : "s"} at ${co.name}${co.jobs.some((j) => j.remote === "remote") ? `, ${co.jobs.filter((j) => j.remote === "remote").length} remote` : ""}.`,
      jobs: co.jobs, depth: 2, canonical: `companies/${co.slug}/`,
    }));
    pages.push(`companies/${co.slug}/`);
  }
  const directory = `
<section class="hero"><h1>Companies</h1><p>${companies.length} companies hiring right now.</p></section>
<ul class="grid">${companies.map((c) => `<li><a href="${esc(c.slug)}/">${esc(c.name)} <span>${c.jobs.length}</span></a></li>`).join("")}</ul>
${postJobBox("../")}`;
  write("companies", "index.html", layout({ title: "Companies hiring", depth: 1, body: directory, canonical: "companies/" }));
  pages.push("companies/");

  // ---------- India (roles located in India; useful for candidates who need no visa) ----------
  const INDIA = /india|bengaluru|bangalore|delhi|gurgaon|gurugram|noida|mumbai|hyderabad|pune|chennai|kolkata|ahmedabad/i;
  const indiaJobs = jobs.filter((j) => INDIA.test(j.location || ""));
  const indiaCos = new Set(indiaJobs.map((j) => j.company)).size;
  pages.push("india/");
  write("india", "index.html", listPage({
    title: "Jobs in India at AI companies",
    heading: "Jobs in India",
    intro: `${indiaJobs.length} open roles in India at ${indiaCos} AI companies. Local candidates need no visa.`,
    jobs: indiaJobs, depth: 1, canonical: "india/",
  }));

  // ---------- Non-tech roles (sales, marketing, support, operations, finance, HR, legal, recruiting) ----------
  const nonTech = jobs.filter((j) => j.category === "gtm" || j.category === "other");
  pages.push("non-tech/");
  write("non-tech", "index.html", listPage({
    title: "Non-tech jobs at AI companies",
    heading: "Non-tech jobs",
    intro: `${nonTech.length} open sales, marketing, support, operations and other non-engineering roles at AI companies.`,
    jobs: nonTech, depth: 1, canonical: "non-tech/",
  }));

  // ---------- Post a job (the money page) ----------
  write("post-a-job", "index.html", layout({
    title: "Post a job",
    description: `Reach engineers and researchers looking for AI jobs. Featured listing ${config.featuredPrice} for ${config.featuredDays} days.`,
    depth: 1, canonical: "post-a-job/", body: postJobPage(jobs.length, companies.length),
  }));
  pages.push("post-a-job/");

  // ---------- Founders hiring now widget ----------
  const founders = founderItems(jobs);
  write("widget", "founders.json", JSON.stringify({ updated: new Date().toISOString(), board: config.siteUrl, items: founders }));
  write("", "widget.js", widgetScript());
  write("widget", "embed.html", embedPage());
  write("widget", "index.html", layout({
    title: "Free widget: Founders hiring now",
    description: "Show the latest founders hiring on X on your own site with one line of code. Free, updates daily.",
    depth: 1, canonical: "widget/", body: widgetPageBody(esc, founders.length),
  }));
  pages.push("widget/");

  // ---------- Data, feed, sitemap ----------
  const slim = jobs.map(({ summary, tags, expires_at, source_url, contact_email, contact_handle, ...j }) => j);
  write("", "jobs.json", JSON.stringify(slim));
  write("", "feed.xml", rss(jobs.slice(0, 100)));
  write("", "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((u) => `<url><loc>${esc(config.siteUrl)}/${esc(u)}</loc></url>`).join("\n")}
</urlset>
`);
  write("", "robots.txt", `User-agent: *\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`);

  // Copy static assets (e.g. static/listing-cover.png → public/listing-cover.png).
  const staticDir = path.join(config.rootDir, "static");
  if (fs.existsSync(staticDir)) {
    for (const f of fs.readdirSync(staticDir)) fs.copyFileSync(path.join(staticDir, f), path.join(config.siteDir, f));
  }

  return { pages: pages.length, jobs: jobs.length, companies: companies.length };
}

function postJobPage(jobCount, companyCount) {
  const cta = config.postJobFormUrl
    ? `<a class="btn" href="${safeUrl(config.postJobFormUrl)}" target="_blank" rel="noopener">Submit your job</a>`
    : config.contactEmail
      ? `<a class="btn" href="mailto:${esc(config.contactEmail)}?subject=${encodeURIComponent("Featured job listing")}">Email us your job</a>`
      : `<span class="btn" aria-disabled="true">Submissions open soon</span>`;
  const pay = config.paymentUrl
    ? `<a class="btn ghost" href="${safeUrl(config.paymentUrl)}" target="_blank" rel="noopener">Pay ${esc(config.featuredPrice)}</a>`
    : "";
  return `
<section class="hero prose">
  <h1>Hire AI engineers and researchers</h1>
  <p>${jobCount.toLocaleString("en-US")} open roles from ${companyCount} AI companies are listed here, so the people browsing are looking for exactly this kind of job. Put yours at the top.</p>
</section>
<div class="plans">
  <div class="plan">
    <h3>Free</h3><div class="price">$0</div>
    <ul><li>If your company uses Greenhouse, Ashby or Lever, we can add your whole careers page</li><li>Listed in the normal feed, sorted by date</li></ul>
    ${config.contactEmail ? `<a class="btn ghost" href="mailto:${esc(config.contactEmail)}?subject=${encodeURIComponent("Add our careers page")}">Request</a>` : ""}
  </div>
  <div class="plan hi">
    <h3>Featured</h3><div class="price">${esc(config.featuredPrice)}</div>
    <ul><li>Pinned to the top of the home page and your role and company pages for ${config.featuredDays} days</li><li>Highlighted with a "Featured" badge</li><li>Included in the RSS feed and job alerts</li></ul>
    <div class="cta-row">${cta}${pay}</div>
  </div>
</div>
<div class="prose">
<h2>How it works</h2>
<ol class="steps">
  <li>Send us your job: title, company, location, remote or not, salary range (optional) and the link to apply.</li>
  <li>Pay ${esc(config.featuredPrice)}${config.paymentUrl ? " using the payment link above" : " (we'll send a payment link)"}.</li>
  <li>Your role goes live, usually within 24 hours, and stays featured for ${config.featuredDays} days.</li>
</ol>
<h2>Questions</h2>
<p><b>Who sees my job?</b> People searching for roles at AI companies: engineers, researchers, designers and operators.</p>
<p><b>Can I edit or remove it?</b> Yes. ${config.contactEmail ? `Email <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>.` : "Just contact us."}</p>
<p><b>Refunds?</b> If we can't publish your listing, you get a full refund.</p>
</div>`;
}

function rss(items) {
  const x = (s) => esc(s);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${x(config.siteName)}</title><link>${x(config.siteUrl)}/</link><description>${x(config.siteTagline)}</description>
${items.map((j) => `<item><title>${x(`${j.title} at ${j.company}`)}</title><link>${safeUrl(j.apply_url)}</link><guid isPermaLink="false">${x(j.id)}</guid><pubDate>${new Date(j.posted_at).toUTCString()}</pubDate><description>${x([j.featured ? "Featured" : "", j.location, REMOTE_LABEL[j.remote], j.salary].filter(Boolean).join(" · "))}</description></item>`).join("\n")}
</channel></rss>
`;
}
