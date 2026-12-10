"""Check a drafted newsletter issue and turn it into a copy-ready page for Substack.

    python tools/newsletter-finish.py <draft.md> <data.json> <out.html>

Every link in the draft must come from data.json (roles, founder posts, board links).
Any other link is turned into plain text and listed in the warnings, so a made-up or
mistyped URL can never reach subscribers.
"""
import html
import json
import re
import sys

import markdown

draft_path, data_path, out_path = sys.argv[1:4]
md = open(draft_path, encoding="utf-8").read().strip()
md = re.sub(r"^```(?:markdown|md)?\s*|\s*```$", "", md).strip()
data = json.load(open(data_path, encoding="utf-8-sig"))

allowed = set(data["links"].values()) | {data["board_url"], data["board_url"] + "/"}
allowed |= {r["apply_url"] for r in data["candidate_roles"]}
allowed |= {f["post_url"] for f in data["founders_hiring_on_x"]}

warnings = []
def check(m):
    text, url = m.group(1), m.group(2).strip()
    if url in allowed:
        return m.group(0)
    warnings.append(url)
    return text
md = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", check, md)

head, _, body = md.partition("\n---\n")
meta = re.findall(r"\*\*(Subject line|Preview text):\*\*\s*(.+)", head)
if not meta or not body.strip():
    sys.exit("Draft is missing the subject/preview header or the body")
title = dict(meta).get("Subject line", "IntroduceJobs Weekly")

body_html = markdown.markdown(body.strip(), extensions=["sane_lists"])
top = "".join(f'<p style="margin:2px 0"><b>{k}:</b> {html.escape(v.strip())}</p>' for k, v in meta)
warn = ""
if warnings:
    warn = '<p style="color:#b42318"><b>Removed links not found in the data</b> (shown as plain text — check those lines): ' + ", ".join(html.escape(w) for w in warnings) + "</p>"

page = f"""<!DOCTYPE html><html><head><meta charset="utf-8"><title>{html.escape(title)} — copy into Substack</title>
<style>body{{font-family:Georgia,serif;max-width:680px;margin:30px auto;padding:0 16px;line-height:1.6;color:#1a1a1a}}
.help{{font-family:system-ui,sans-serif;background:#fff7e6;border:1px solid #f0d28c;border-radius:8px;padding:12px 16px;margin-bottom:22px;font-size:14px}}
#post{{border-top:2px dashed #ccc;padding-top:10px}} blockquote{{border-left:3px solid #999;margin-left:0;padding-left:14px;color:#444}}</style></head><body>
<div class="help"><b>Draft for review.</b> Read it, fix anything that looks off, then: put the subject line in Substack's Title and the preview text in its Subtitle. Click the button and paste (Ctrl+V) into the Substack post editor.<br><br>{top}{warn}<br>
<button onclick="const r=document.createRange();r.selectNodeContents(document.getElementById('post'));const s=getSelection();s.removeAllRanges();s.addRange(r);document.execCommand('copy');this.textContent='Copied! Now paste into Substack (Ctrl+V)'">Copy the post</button></div>
<div id="post">{body_html}</div></body></html>"""
open(out_path, "w", encoding="utf-8").write(page)
print(f"Wrote {out_path}" + (f" ({len(warnings)} link(s) removed: {', '.join(warnings)})" if warnings else ""))
