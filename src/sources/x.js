// Part 1 — Fetch candidate posts from the official X API v2 (recent search).
// Returns a normalized array: { id, text, url, created_at, author: {username, name} }
import { config } from "../config.js";

const SEARCH_URL = "https://api.x.com/2/tweets/search/recent";

export async function fetchFromX({ sinceId } = {}) {
  if (!config.xBearerToken) {
    throw new Error('X_BEARER_TOKEN is not set. Remove "x" from SOURCES or add a key.');
  }

  const posts = [];
  let nextToken;

  for (let page = 0; page < config.xMaxPages; page++) {
    const params = new URLSearchParams({
      query: config.xQuery,
      max_results: String(Math.min(100, Math.max(10, config.xMaxResults))),
      "tweet.fields": "created_at,author_id,entities,lang",
      expansions: "author_id",
      "user.fields": "username,name",
    });
    // since_id and next_token are mutually exclusive in practice for our loop:
    // since_id bounds the window, next_token pages within it.
    if (sinceId) params.set("since_id", sinceId);
    if (nextToken) params.set("next_token", nextToken);

    const res = await fetch(`${SEARCH_URL}?${params}`, {
      headers: { Authorization: `Bearer ${config.xBearerToken}` },
      signal: AbortSignal.timeout(15_000),
    });

    if (res.status === 429) {
      const reset = res.headers.get("x-rate-limit-reset");
      console.warn(`[x] rate limited; resets at ${reset ? new Date(reset * 1000).toISOString() : "unknown"}`);
      break;
    }
    if (!res.ok) {
      throw new Error(`[x] ${res.status} ${res.statusText}: ${await res.text()}`);
    }

    const body = await res.json();
    const users = new Map((body.includes?.users || []).map((u) => [u.id, u]));

    for (const t of body.data || []) {
      const u = users.get(t.author_id) || {};
      posts.push({
        id: t.id,
        text: expandUrls(t),
        created_at: t.created_at,
        author: { username: u.username || "", name: u.name || "" },
        url: `https://x.com/${u.username || "i"}/status/${t.id}`,
      });
    }

    nextToken = body.meta?.next_token;
    if (!nextToken) break;
  }

  return posts;
}

// X shortens links to t.co; swap in the expanded URL so apply links are usable.
function expandUrls(tweet) {
  let text = tweet.text;
  for (const u of tweet.entities?.urls || []) {
    if (u.url && u.expanded_url) text = text.replaceAll(u.url, u.expanded_url);
  }
  return text;
}
