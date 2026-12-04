// Optional free social source: Bluesky searchPosts using an App Password.
// Returns normalized posts: { id, text, url, created_at, author: { username, name } }
import { config } from "../config.js";

const BSKY_SESSION_URL = "https://bsky.social/xrpc/com.atproto.server.createSession";
const BSKY_SEARCH_URL = "https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts";

async function createSession() {
  const res = await fetch(BSKY_SESSION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      identifier: config.bskyIdentifier,
      password: config.bskyAppPassword,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`[bsky] auth ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.accessJwt;
}

export async function fetchFromBluesky() {
  if (!config.bskyIdentifier || !config.bskyAppPassword) return [];
  const jwt = await createSession();
  const seen = new Set();
  const posts = [];

  for (const query of config.bskyQueries) {
    const params = new URLSearchParams({ q: query, limit: "25", sort: "latest" });
    const res = await fetch(`${BSKY_SEARCH_URL}?${params}`, {
      headers: { Authorization: `Bearer ${jwt}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.warn(`[bsky] search "${query}" ${res.status}`);
      continue;
    }
    const body = await res.json();
    for (const p of body.posts || []) {
      const rkey = String(p.uri || "").split("/").pop();
      const handle = p.author?.handle || "";
      if (!rkey || !handle || seen.has(p.uri)) continue;
      seen.add(p.uri);
      posts.push({
        id: rkey,
        text: p.record?.text || "",
        created_at: p.record?.createdAt || p.indexedAt,
        author: { username: handle, name: p.author?.displayName || handle },
        url: `https://bsky.app/profile/${handle}/post/${rkey}`,
      });
    }
  }
  return posts;
}
