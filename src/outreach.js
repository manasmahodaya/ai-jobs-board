#!/usr/bin/env node
// Scrapes "we're hiring" / AI hiring posts and generates ready-to-send outreach leads
// in data/outreach.csv and data/outreach.md (plus optional OUTREACH_WEBHOOK_URL).
//
//   npm run outreach
//   node src/outreach.js --from-jobs   # build leads from saved data/jobs.json (no network)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "./config.js";
import { extractEmail, makeJob } from "./normalize.js";
import { loadJobs, readJson, writeJson } from "./store.js";
import { hackerNews, hackerNewsHiringComments, remoteOk } from "./sources/community.js";

const COMMUNITY_SOURCES = new Set(["hackernews", "hn-comment", "remoteok", "x", "bsky"]);

// `listedSlug` is the company's slug on the published board, or null when the job
// is not on the board. The pitch only says "I listed it" when that is true.
export function buildPitch(lead, { siteUrl = config.siteUrl, featuredPrice = config.featuredPrice, listedSlug = null } = {}) {
  const company = lead.company || "your team";
  const role = lead.title && lead.title !== "Multiple roles" ? lead.title : "your AI role";
  const companyPage = listedSlug ? `${siteUrl}/companies/${listedSlug}/` : "";
  const postJobUrl = `${siteUrl}/post-a-job/`;
  const pin =
    `Since bigger labs fill the main feed, you can pin ${role} to the top of the homepage and category page for ${config.featuredDays} days for ${featuredPrice} here: ${postJobUrl}\n\n` +
    `Happy to share a 50% launch code if you want to test it this week!`;

  if (listedSlug) {
    return {
      subject: `Listed ${company} on ${config.siteName}`,
      message:
        `Hey — saw ${company} is hiring for ${role}. ` +
        `I listed it on ${config.siteName} (${companyPage}), which aggregates AI roles across ~50 labs + Hacker News.\n\n` + pin,
      companyPage,
      postJobUrl,
    };
  }
  return {
    subject: `${company}'s ${role} on ${config.siteName}?`,
    message:
      `Hey — saw ${company} is hiring for ${role}. ` +
      `I run ${config.siteName} (${siteUrl}/), which aggregates AI roles across ~50 labs + Hacker News.\n\n` + pin,
    companyPage,
    postJobUrl,
  };
}

// Reads the published board's jobs.json and maps each job id to its company slug
// as the site shows it. Returns null if the board can't be read, so no lead
// claims a listing that can't be confirmed.
export async function fetchBoardIndex(siteUrl = config.siteUrl) {
  try {
    const res = await fetch(`${siteUrl}/jobs.json`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return boardIndex(await res.json());
  } catch (err) {
    console.warn(`  ✗ Could not read ${siteUrl}/jobs.json (${err.message}); pitches won't claim a listing.`);
    return null;
  }
}

export const boardIndex = (publishedJobs) => new Map(publishedJobs.map((j) => [j.id, j.company_slug]));

export function toOutreachLeads(jobs, { seenIds = new Set(), seenCompanies = new Set(), includeAllSources = false, board = null } = {}) {
  const leads = [];
  const batchIds = new Set(seenIds);
  const batchCompanies = new Set(seenCompanies);

  for (const j of jobs) {
    if (!includeAllSources && !COMMUNITY_SOURCES.has(j.source)) continue;
    if (!j.id || batchIds.has(j.id)) continue;
    const coKey = j.company_slug || "";
    if (coKey && coKey !== "company" && batchCompanies.has(coKey)) continue;

    batchIds.add(j.id);
    if (coKey && coKey !== "company") batchCompanies.add(coKey);

    const email = j.contact_email || extractEmail(j.summary || "");
    const listedSlug = board?.get(j.id) || null;
    const { subject, message, companyPage, postJobUrl } = buildPitch(j, { listedSlug });
    const mailto_url = email
      ? `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`
      : "";

    leads.push({
      status: "new",
      discovered_at: new Date().toISOString().slice(0, 10),
      source: j.source,
      company: j.company || "(unknown)",
      role: j.title || "Open role",
      remote: j.remote || "unspecified",
      contact_email: email || "",
      contact_handle: j.contact_handle || "",
      post_url: j.source_url || j.apply_url || "",
      apply_url: j.apply_url || "",
      on_board: listedSlug ? "yes" : "no",
      board_url: companyPage,
      post_job_url: postJobUrl,
      mailto_url,
      pitch_subject: subject,
      pitch_message: message,
      id: j.id,
      company_slug: coKey,
    });
  }
  return leads;
}

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export function formatCsv(leads) {
  const cols = [
    "status", "discovered_at", "source", "company", "role", "remote",
    "contact_email", "contact_handle", "post_url", "apply_url",
    "on_board", "board_url", "pitch_subject", "pitch_message",
  ];
  const lines = [cols.join(",")];
  for (const l of leads) lines.push(cols.map((c) => csvCell(l[c])).join(","));
  return lines.join("\n") + "\n";
}

export function formatMarkdown(leads) {
  const lines = [
    `# Hiring Outreach Leads (${new Date().toISOString().slice(0, 10)})`,
    "",
    `Total new leads: **${leads.length}**`,
    "",
    "Nothing here has been sent. Review each pitch before you send it.",
    "",
  ];
  if (!leads.length) {
    lines.push("No new hiring posts found in this run.");
    return lines.join("\n") + "\n";
  }
  for (const [i, l] of leads.entries()) {
    const contact = [
      l.contact_email && `[Email](${l.mailto_url}) (\`${l.contact_email}\`)`,
      l.contact_handle && `Handle: \`${l.contact_handle}\``,
      l.post_url && `[Original Post](${l.post_url})`,
    ].filter(Boolean).join(" · ");

    lines.push(`## ${i + 1}. ${l.company} — ${l.role} (${l.source})`);
    if (contact) lines.push(`- **Contact:** ${contact}`);
    if (l.apply_url) lines.push(`- **Apply URL:** ${l.apply_url}`);
    lines.push(`- **On the board:** ${l.on_board === "yes" ? `yes, ${l.board_url}` : "no (the pitch doesn't claim it is)"}`);
    lines.push(`- **Pitch:**\n\n> ${l.pitch_message.replace(/\n/g, "\n> ")}\n`);
  }
  return lines.join("\n");
}

async function fetchSocialPosts(posts, sourceName, extractJobs, useAi) {
  if (!posts.length) return [];
  const extracted = await extractJobs(posts, { useAi });
  return extracted
    .filter((j) => j.is_hiring_post && j.confidence >= config.minConfidence)
    .map((j) =>
      makeJob({
        id: `${sourceName}:${j.id}`,
        source: sourceName,
        company: j.company || j.author?.name,
        title: j.role || "Open role",
        location: j.location,
        remote: j.remote,
        employment_type: j.employment_type,
        salary: j.salary,
        apply_url: j.apply_url,
        source_url: j.post_url,
        contact_email: extractEmail(j.text),
        contact_handle: j.author?.username ? (sourceName === "x" ? `@${j.author.username}` : j.author.username) : null,
        posted_at: j.posted_at,
        tags: j.tags,
        summary: j.text,
      }),
    );
}

async function collectLiveLeads() {
  const { extractJobs } = await import("./extract.js");
  const useAi = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const collected = [];

  const tasks = [
    ["HN Who is Hiring", async () => collected.push(...(await hackerNews()))],
    ["HN 'we are hiring' comments", async () => {
      const posts = await hackerNewsHiringComments(30);
      collected.push(...(await fetchSocialPosts(posts, "hn-comment", extractJobs, useAi)));
    }],
    ["Remote OK", async () => collected.push(...(await remoteOk()))],
  ];

  if (config.xBearerToken) {
    tasks.push(["X 'we are hiring'", async () => {
      const { fetchFromX } = await import("./sources/x.js");
      const posts = await fetchFromX();
      collected.push(...(await fetchSocialPosts(posts, "x", extractJobs, useAi)));
    }]);
  }

  if (config.bskyIdentifier && config.bskyAppPassword) {
    tasks.push(["Bluesky 'we are hiring'", async () => {
      const { fetchFromBluesky } = await import("./sources/bsky.js");
      const posts = await fetchFromBluesky();
      collected.push(...(await fetchSocialPosts(posts, "bsky", extractJobs, useAi)));
    }]);
  }

  for (const [label, fn] of tasks) {
    try {
      await fn();
    } catch (err) {
      console.warn(`  ✗ ${label}: ${err.message}`);
    }
  }
  return collected;
}

async function pushOutreachWebhook(leads) {
  if (!config.outreachWebhookUrl || !leads.length) return 0;
  let sent = 0;
  for (const lead of leads) {
    try {
      const res = await fetch(config.outreachWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lead),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) sent++;
      else console.error(`[outreach-webhook] ${res.status} for ${lead.company}`);
    } catch (err) {
      console.error(`[outreach-webhook] failed for ${lead.company}: ${err.message}`);
    }
  }
  return sent;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const state = readJson(config.outreachStateFile, { seenIds: [], seenCompanies: [] });
  const seenIds = new Set(state.seenIds || []);
  const seenCompanies = new Set(state.seenCompanies || []);

  // Pitches link to the board, so a placeholder address would send people to a dead page.
  if (/\/\/example\./.test(config.siteUrl)) {
    throw new Error("SITE_URL is not set. Set it to your live board's address before generating pitches.");
  }

  const jobs = args.has("--from-jobs") ? loadJobs() : await collectLiveLeads();
  const board = await fetchBoardIndex();
  const leads = toOutreachLeads(jobs, {
    seenIds,
    seenCompanies,
    includeAllSources: args.has("--all"),
    board,
  });

  fs.mkdirSync(path.dirname(config.outreachCsvFile), { recursive: true });
  fs.writeFileSync(config.outreachCsvFile, formatCsv(leads));
  fs.writeFileSync(config.outreachMdFile, formatMarkdown(leads));

  for (const l of leads) {
    seenIds.add(l.id);
    if (l.company_slug && l.company_slug !== "company") seenCompanies.add(l.company_slug);
  }
  writeJson(config.outreachStateFile, {
    seenIds: [...seenIds].slice(-5000),
    seenCompanies: [...seenCompanies].slice(-5000),
    lastRun: new Date().toISOString(),
  });

  const pushed = await pushOutreachWebhook(leads);
  console.log(`Outreach: ${leads.length} new leads → data/outreach.csv & data/outreach.md`);
  if (pushed) console.log(`Outreach webhook: sent ${pushed}`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
