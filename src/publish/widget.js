// "Founders hiring now" embeddable widget.
//
// Anyone can show the latest founder hiring posts from X on their own site, newsletter
// page or community hub with one line of code. Every widget links back to the board and
// the newsletter, so it brings readers to us at no cost.
//
// Output (all inside public/):
//   widget.js                 the embed script (Shadow DOM, so host CSS can't break it)
//   widget/founders.json      the data it reads: our own one-line summaries + a link to
//                             the original post (we never copy the tweet text itself)
//   widget/embed.html         iframe version for tools that block scripts (Notion, etc.)
//   widget/index.html         "get the widget" page with live preview and copy-paste code
import { config } from "../config.js";

const MAX_ITEMS = 50;

// Founder posts from the merged job list, newest first, in the public widget format.
export function founderItems(jobs) {
  return jobs
    .filter((j) => (j.tags || []).includes("founder-post") && /^https?:\/\//i.test(j.source_url || ""))
    .sort((a, b) => new Date(b.posted_at) - new Date(a.posted_at))
    .slice(0, MAX_ITEMS)
    .map((j) => ({
      title: j.title,
      company: j.company,
      handle: j.contact_handle || null,
      location: j.location || "",
      remote: j.remote || "unspecified",
      salary: j.salary || null,
      posted_at: j.posted_at,
      url: j.source_url,
      summary: j.summary || "",
    }));
}

// The browser script. Kept dependency-free and small; settings come from data-* attributes:
//   data-limit="5"        how many posts (1-20)
//   data-filter="india"   india | remote | any word to match in title, company or summary
//   data-theme="auto"     auto | light | dark
//   data-title="..."      heading text
export function widgetScript() {
  const brand = config.siteName;
  const newsletter = config.newsletterUrl;
  return `/*! ${brand} - Founders hiring now widget. ${config.siteUrl}/widget/ */
(function () {
  "use strict";
  var me = document.currentScript;
  var base = me && me.src ? me.src.replace(/widget\\.js(\\?.*)?$/, "") : "";
  if (!base) return;
  var BRAND = ${JSON.stringify(brand)}, NEWS = ${JSON.stringify(newsletter)};
  var INDIA = /india|bengaluru|bangalore|delhi|gurgaon|gurugram|noida|mumbai|hyderabad|pune|chennai|kolkata|ahmedabad/i;
  var RL = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
  var dataP = null;
  function load() {
    if (!dataP) dataP = fetch(base + "widget/founders.json", { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
    return dataP;
  }
  function e(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function u(s) { return /^https?:\\/\\//i.test(s || "") ? e(s) : "#"; }
  function ago(iso) {
    var d = (Date.now() - new Date(iso)) / 864e5;
    return d < 1 ? "today" : d < 2 ? "1d ago" : d < 30 ? Math.floor(d) + "d ago" : Math.floor(d / 30) + "mo ago";
  }
  function ref(url, medium) {
    if (!/^https?:/.test(url || "")) return "";
    return url + (url.indexOf("?") < 0 ? "?" : "&") + "utm_source=" + encodeURIComponent(location.hostname || "embed") + "&utm_medium=" + medium;
  }
  function pick(items, filter) {
    var f = (filter || "").trim().toLowerCase();
    if (!f) return items;
    if (f === "india") return items.filter(function (i) { return INDIA.test(i.location || ""); });
    if (f === "remote") return items.filter(function (i) { return i.remote === "remote" || /remote/i.test(i.location || ""); });
    return items.filter(function (i) { return (i.title + " " + i.company + " " + i.summary).toLowerCase().indexOf(f) >= 0; });
  }
  var CSS =
    ":host{all:initial;display:block}" +
    ".w{--bg:#fff;--ink:#14161b;--mut:#646a78;--line:#e6e6e1;--acc:#4f46e5;--pill:#f1f2f5;" +
    "font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:var(--ink);background:var(--bg);" +
    "border:1px solid var(--line);border-radius:14px;padding:14px 16px;max-width:560px;box-sizing:border-box}" +
    ".w.dark{--bg:#161920;--ink:#e9eaee;--mut:#959cab;--line:#262a33;--acc:#8b85ff;--pill:#20242d}" +
    ".hd{display:flex;align-items:center;gap:8px;margin:0 0 6px;font-weight:700;font-size:15px}" +
    ".dot{width:8px;height:8px;border-radius:50%;background:#16a34a;box-shadow:0 0 0 3px rgba(22,163,74,.18)}" +
    "ul{list-style:none;margin:0;padding:0}li{padding:10px 0;border-top:1px solid var(--line)}li:first-child{border-top:0}" +
    "a{color:inherit}.t{font-weight:600;text-decoration:none}.t:hover{color:var(--acc);text-decoration:underline}" +
    ".co{color:var(--mut);font-size:13px}.s{margin:4px 0 0;font-size:13px}" +
    ".m{display:flex;gap:6px;flex-wrap:wrap;margin-top:5px;font-size:12px;color:var(--mut)}" +
    ".p{background:var(--pill);border-radius:999px;padding:1px 8px}" +
    ".ft{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;border-top:1px solid var(--line);margin-top:4px;padding-top:10px;font-size:12px;color:var(--mut)}" +
    ".ft a{color:var(--acc);text-decoration:none;font-weight:600}.ft a:hover{text-decoration:underline}" +
    ".em{color:var(--mut);padding:8px 0}";
  function render(el) {
    if (el.__fhw) return;
    el.__fhw = 1;
    var limit = Math.max(1, Math.min(20, parseInt(el.getAttribute("data-limit"), 10) || 5));
    var theme = el.getAttribute("data-theme") || "auto";
    var dark = theme === "dark" || (theme === "auto" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
    var title = el.getAttribute("data-title") || "Founders hiring now";
    var root = el.attachShadow ? el.attachShadow({ mode: "open" }) : el;
    var foot = '<div class="ft"><span>via <a href="' + u(ref(base, "widget")) + '" target="_blank" rel="noopener">' + e(BRAND) + "</a></span>" +
      (NEWS ? '<a href="' + u(ref(NEWS, "widget")) + '" target="_blank" rel="noopener">Get these every week &rarr;</a>' : "") + "</div>";
    function paint(inner) {
      root.innerHTML = "<style>" + CSS + '</style><div class="w' + (dark ? " dark" : "") + '"><div class="hd"><span class="dot"></span>' + e(title) + "</div>" + inner + foot + "</div>";
    }
    paint('<div class="em">Loading&hellip;</div>');
    load().then(function (data) {
      var items = pick(data.items || [], el.getAttribute("data-filter")).slice(0, limit);
      if (!items.length) return paint('<div class="em">No new founder posts right now. Check back soon.</div>');
      paint("<ul>" + items.map(function (i) {
        var meta = [i.location && '<span class="p">' + e(i.location) + "</span>", RL[i.remote] && !/remote/i.test(i.location || "") && '<span class="p">' + RL[i.remote] + "</span>",
          i.salary && '<span class="p">' + e(i.salary) + "</span>", "<span>" + ago(i.posted_at) + "</span>"].filter(Boolean).join("");
        return '<li><a class="t" href="' + u(i.url) + '" target="_blank" rel="noopener nofollow">' + e(i.title) + "</a>" +
          '<div class="co">' + e(i.company) + (i.handle ? " &middot; " + e(i.handle) : "") + "</div>" +
          (i.summary ? '<p class="s">' + e(i.summary) + "</p>" : "") + '<div class="m">' + meta + "</div></li>";
      }).join("") + "</ul>");
    }).catch(function () { paint('<div class="em">Couldn&rsquo;t load posts. <a href="' + u(base) + '" target="_blank" rel="noopener">See them on ' + e(BRAND) + "</a>.</div>"); });
  }
  function init() {
    var els = document.querySelectorAll("[data-founders-hiring]");
    if (!els.length && me && me.parentNode) {
      var d = document.createElement("div");
      d.setAttribute("data-founders-hiring", "");
      ["limit", "filter", "theme", "title"].forEach(function (k) { var v = me.getAttribute("data-" + k); if (v) d.setAttribute("data-" + k, v); });
      me.parentNode.insertBefore(d, me);
      els = [d];
    }
    for (var i = 0; i < els.length; i++) render(els[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
`;
}

// iframe page: reads ?limit=&filter=&theme=&title= and hands them to the script.
export function embedPage() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Founders hiring now</title><meta name="robots" content="noindex">
<style>html,body{margin:0;background:transparent}</style></head>
<body><div id="w" data-founders-hiring></div>
<script>(function(){var q=new URLSearchParams(location.search),w=document.getElementById("w");
["limit","filter","theme","title"].forEach(function(k){var v=q.get(k);if(v)w.setAttribute("data-"+k,v.slice(0,80))});})();</script>
<script src="../widget.js"></script>
</body></html>`;
}

// Body of the "get the widget" page (wrapped in the site layout by site.js).
export function widgetPageBody(esc, count) {
  const url = config.siteUrl;
  const scriptCode = `<div data-founders-hiring data-limit="5"></div>\n<script src="${url}/widget.js" async></script>`;
  const iframeCode = `<iframe src="${url}/widget/embed.html?limit=5" width="100%" height="560" style="border:0" title="Founders hiring now" loading="lazy"></iframe>`;
  const contact = config.contactEmail
    ? `<a class="btn ghost" href="mailto:${esc(config.contactEmail)}?subject=${encodeURIComponent("Founders hiring widget")}">Ask about a custom feed</a>`
    : "";
  return `
<style>
.wg{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start;margin-top:10px}@media (max-width:760px){.wg{grid-template-columns:1fr}}
.code{position:relative;margin:8px 0 18px}.code pre{background:var(--pill);border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto;font-size:12.5px;white-space:pre-wrap;word-break:break-all;margin:0}
.code button{position:absolute;top:8px;right:8px;font-size:12px;padding:5px 10px}
table.opts{border-collapse:collapse;width:100%;font-size:14px}table.opts td{border-top:1px solid var(--line);padding:7px 6px;vertical-align:top}table.opts code{background:var(--pill);padding:1px 5px;border-radius:5px}
</style>
<section class="hero"><h1>Free widget: Founders hiring now</h1>
<p>Show the latest founders posting "we're hiring" on X on your own website, blog, community page or placement-cell site. One line of code. Updates itself every day. Free forever.</p>
<p style="color:var(--muted);font-size:14px">${count} founder post${count === 1 ? "" : "s"} in the feed right now.</p></section>
<div class="wg">
<div>
<h2 class="sec">1. Paste this where you want it</h2>
<div class="code"><pre id="c1">${esc(scriptCode)}</pre><button class="btn ghost" data-copy="c1">Copy</button></div>
<h2 class="sec">Can't add scripts? Use an iframe</h2>
<p style="color:var(--muted);margin:0">For Notion, Google Sites and other site builders that only allow embeds.</p>
<div class="code"><pre id="c2">${esc(iframeCode)}</pre><button class="btn ghost" data-copy="c2">Copy</button></div>
<h2 class="sec">Options</h2>
<table class="opts">
<tr><td><code>data-limit</code></td><td>How many posts to show, 1 to 20. Default 5.</td></tr>
<tr><td><code>data-filter</code></td><td><code>india</code>, <code>remote</code>, or any word such as <code>engineer</code> or <code>design</code>.</td></tr>
<tr><td><code>data-theme</code></td><td><code>auto</code> (follows the reader's device), <code>light</code> or <code>dark</code>.</td></tr>
<tr><td><code>data-title</code></td><td>Your own heading, e.g. "Startups hiring this week".</td></tr>
</table>
<p style="color:var(--muted);font-size:14px">In the iframe, use the same names in the link: <code>embed.html?limit=8&amp;filter=india&amp;theme=dark</code>.</p>
<div class="cta-row" style="margin-top:18px">${contact}<a class="btn ghost" href="../post-a-job/">Hiring? Get featured</a></div>
</div>
<div>
<h2 class="sec">Live preview</h2>
<div data-founders-hiring data-limit="5"></div>
</div>
</div>
<script src="../widget.js"></script>
<script>document.querySelectorAll("[data-copy]").forEach(function(b){b.addEventListener("click",function(){var t=document.getElementById(b.dataset.copy).textContent;navigator.clipboard.writeText(t).then(function(){b.textContent="Copied";setTimeout(function(){b.textContent="Copy"},1500)})})});</script>`;
}
