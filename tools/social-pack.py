"""Weekly social posting pack from the 30-day content calendar.

    python tools/social-pack.py rows   <calendar.xlsx> <start YYYY-MM-DD> <end YYYY-MM-DD>   > rows.json
    python tools/social-pack.py render <posts.json> <rows.json> <board.json> <out.html>

`rows` reads the calendar rows due in the date range. `render` checks Claude's finished
posts (every link must come from the calendar or the live board data; X posts must fit
280 characters) and writes a page with one copy button per post, for pasting into Buffer.
"""
import datetime as dt
import html
import json
import re
import sys

LIMIT = {"x": 280}


def rows(cal, start, end):
    import openpyxl
    ws = openpyxl.load_workbook(cal, data_only=False)["Calendar"]
    head = [c.value for c in ws[1]]
    s, e = dt.date.fromisoformat(start), dt.date.fromisoformat(end)
    out = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        rec = dict(zip(head, r))
        d = rec.get("Date")
        if not isinstance(d, (dt.date, dt.datetime)):
            continue
        d = d.date() if isinstance(d, dt.datetime) else d
        if s <= d <= e and rec.get("Status") != "Skipped":
            out.append({
                "date": d.isoformat(), "weekday": d.strftime("%A"), "project": rec.get("Project"),
                "channel": rec.get("Channel"), "format": rec.get("Format"), "topic": rec.get("Topic / hook"),
                "draft": rec.get("Draft copy (edit before posting)"), "link": rec.get("Link"),
                "status": rec.get("Status"),
            })
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)


def render(posts_p, rows_p, board_p, out_p):
    posts = json.load(open(posts_p, encoding="utf-8-sig"))
    rws = json.load(open(rows_p, encoding="utf-8-sig"))
    board = json.load(open(board_p, encoding="utf-8-sig"))
    allowed = {r["link"] for r in rws if str(r.get("link", "")).startswith("http")}
    allowed |= set(board["links"].values()) | {board["board_url"]}
    allowed |= {f["post_url"] for f in board.get("founders_hiring_on_x", [])}
    allowed |= {"https://introducejobs.substack.com", "https://mahodaya.substack.com", "https://fsidaily.substack.com"}
    norm = lambda u: u.rstrip("/").replace("https://", "").replace("http://", "").lower()
    ok_hosts = {norm(a) for a in allowed}

    def link_issues(text):
        bad = []
        for u in re.findall(r"(?:https?://)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:/[^\s)]*)?", text, flags=re.I):
            n = norm(u)
            if "." not in n or n.split("/")[0] in {"e.g", "i.e"}:
                continue
            if not any(n == h or n.startswith(h + "/") or h.startswith(n) for h in ok_hosts):
                bad.append(u)
        return bad

    cards = []
    for i, p in enumerate(posts):
        parts = p.get("parts") or [p.get("text", "")]
        kind = "x" if str(p.get("channel", "")).lower().startswith("x") else ""
        warn = []
        for n, t in enumerate(parts, 1):
            if kind == "x" and len(t) > LIMIT["x"]:
                warn.append(f"Part {n} is {len(t)} characters (X limit 280) — shorten it.")
            bad = link_issues(t)
            if bad:
                warn.append(f"Part {n} has a link not found in the calendar or board data: {', '.join(bad)} — check it.")
        blocks = "".join(
            f'<div class="part"><div class="meta">{"Part %d/%d · " % (n, len(parts)) if len(parts) > 1 else ""}{len(t)} chars'
            f' <button onclick="cp(\'p{i}_{n}\',this)">Copy</button></div><pre id="p{i}_{n}">{html.escape(t)}</pre></div>'
            for n, t in enumerate(parts, 1))
        w = "".join(f'<p class="warn">⚠ {html.escape(x)}</p>' for x in warn)
        how = html.escape(p.get("how_to_post", ""))
        cards.append(f'<section><h2>{html.escape(p.get("date",""))} · {html.escape(p.get("weekday",""))} · {html.escape(p.get("channel",""))}</h2>'
                     f'<p class="sub"><b>When:</b> {html.escape(p.get("time",""))} &nbsp; <b>Project:</b> {html.escape(str(p.get("project","")))}'
                     f'{" &nbsp; <b>How:</b> " + how if how else ""}</p>{w}{blocks}</section>')

    manual = [r for r in rws if not any(r["date"] == p.get("date") and str(r["channel"]) == str(p.get("channel")) for p in posts)]
    todo = "".join(f'<li><b>{html.escape(r["date"])} · {html.escape(str(r["channel"]))}</b> — {html.escape(str(r["topic"]))}</li>' for r in manual)
    page = f"""<!DOCTYPE html><html><head><meta charset="utf-8"><title>Social pack {html.escape(rws[0]['date'] if rws else '')}</title>
<style>body{{font-family:system-ui,Segoe UI,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#1a1a1a}}
section{{border:1px solid #ddd;border-radius:8px;padding:12px 16px;margin:14px 0}}h2{{font-size:16px;margin:0 0 4px}}.sub{{color:#555;font-size:13px;margin:0 0 8px}}
pre{{white-space:pre-wrap;font-family:inherit;background:#f7f7f9;border-radius:6px;padding:10px;margin:4px 0 10px}}.meta{{font-size:12px;color:#777}}
.warn{{color:#b42318;font-size:13px}}.help{{background:#fff7e6;border:1px solid #f0d28c;border-radius:8px;padding:12px 16px}}button{{margin-left:8px}}</style>
<script>function cp(id,b){{navigator.clipboard.writeText(document.getElementById(id).innerText);b.textContent='Copied';}}</script></head><body>
<div class="help"><b>This week's posts — {len(posts)} to schedule.</b> For each one: click Copy, paste into Buffer for that account, set the date and time shown, add the image if it says so. For an X thread, add each part as the next post in the thread.<br>Read each post once before scheduling: it was drafted by Claude from your calendar and the live board numbers.</div>
{''.join(cards)}
<section><h2>Do these yourself (not for Buffer)</h2><ul>{todo or '<li>Nothing this week.</li>'}</ul></section></body></html>"""
    open(out_p, "w", encoding="utf-8").write(page)
    print(f"Wrote {out_p}: {len(posts)} posts, {len(manual)} manual items, {sum('⚠' in c for c in cards)} with warnings")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "rows":
        rows(*sys.argv[2:5])
    elif cmd == "render":
        render(*sys.argv[2:6])
    else:
        sys.exit(__doc__)
