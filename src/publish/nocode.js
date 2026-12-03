// Part 4b — Push new jobs to no-code tools.
//
// Airtable: create a table with the fields listed in README.md, then point Softr,
//   Glide, Noloco or Airtable Interfaces at it for a no-code job board.
// Webhook: POSTs each new job as JSON. Use with Make, Zapier or n8n to forward into
//   Webflow CMS, Framer CMS, Notion, Google Sheets, Slack, Telegram, etc.
import { config } from "../config.js";

const AIRTABLE_FIELDS = (j) => ({
  "Job ID": j.id,
  Title: j.title,
  Company: j.company,
  Category: j.category,
  Location: j.location || "",
  Remote: j.remote,
  Type: j.employment_type,
  Salary: j.salary || "",
  "Apply URL": j.apply_url,
  Source: j.source,
  "Posted At": j.posted_at,
});

export async function pushToAirtable(jobs) {
  if (!config.airtableToken || !config.airtableBaseId || jobs.length === 0) return 0;
  const url = `https://api.airtable.com/v0/${config.airtableBaseId}/${encodeURIComponent(config.airtableTable)}`;
  let sent = 0;
  // Airtable accepts max 10 records per request and ~5 requests/second.
  for (let i = 0; i < jobs.length; i += 10) {
    const records = jobs.slice(i, i + 10).map((j) => ({ fields: AIRTABLE_FIELDS(j) }));
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.airtableToken}`, "Content-Type": "application/json" },
      // performUpsert on Job ID means re-runs never create duplicates.
      body: JSON.stringify({ records, typecast: true, performUpsert: { fieldsToMergeOn: ["Job ID"] } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.error(`[airtable] ${res.status}: ${await res.text()}`);
      break;
    }
    sent += records.length;
    await new Promise((r) => setTimeout(r, 250));
  }
  return sent;
}

export async function pushToWebhook(jobs) {
  if (!config.webhookUrl || jobs.length === 0) return 0;
  let sent = 0;
  for (const job of jobs) {
    try {
      const res = await fetch(config.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(job),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) sent++;
      else console.error(`[webhook] ${res.status} for ${job.id}`);
    } catch (err) {
      console.error(`[webhook] failed for ${job.id}: ${err.message}`);
    }
  }
  return sent;
}
