// Shared HTTP JSON helper with status checking and timeout.
export async function fetchJson(url, headers = {}, timeoutMs = 15_000) {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}
