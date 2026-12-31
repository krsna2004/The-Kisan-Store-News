# TKS News End-to-End Automation Workflow & Orchestrator Playbook

This document gives the **Orchestrator** full visibility into every stage of TKS News (`news.thekisanstore.in`), how failures happen, how to recover from them, and how to supervise writer subagents so they never get stuck in loops.

---

## 1. End-to-End Pipeline Architecture

```text
1. Discovery      node desk/tool.mjs today (or web search + brief)
                        |  writes desk/today/<n>.md (target + 2 briefs)
2. Selection      Orchestrator picks target diverse stories + 2 backups
                        |  checks live feed + NEVER leave-out list + CI_BLOCKED hosts
3. Writing        Parallel self subagents (one per brief, WRITE.md)
                        |  a) Search real licensed photo (desk/tool.mjs photo)
                        |  b) Download & validate (desk/tool.mjs fetch-photo)
                        |  c) Visually inspect with view_file
                        |  d) AI fallback (generate_image) ONLY if no real photo matches
                        |  e) Write desk/inbox/<slug>/story.json (with credits)
4. Local Gate     node desk/tool.mjs send <slug> [--extra | --draft]
                        |  validates cover exists, dimensions >= 1000x560, NOT blank/gradient,
                        |  validates picture_rights + picture_credit + picture_source_url,
                        |  validates facts/figures/names/sources/Hindi/SEO
                        |  commits & pushes isolated branch bot/{news|extra|draft}-<slug>
5. Verify Gate    Orchestrator runs node desk/tool.mjs verify <slug1> <slug2> ...
                        |  confirms local + remote branch has BOTH story.json & valid cover,
                        |  confirms attribution metadata & no batch duplicates
6. GitHub CI      story-arrived.yml -> newsdesk.yml (runs desk/run.mjs + desk/inbox.mjs on main)
                        |  re-opens sources, re-validates story + cover + anti-gradient check,
                        |  fails closed if cover is missing/invalid/blank
7. Backend & DB   Cloudflare Worker (/desk/picture, /desk/story) -> Supabase (news.media, news.articles)
                        |  migration 20261231050000 stores real credit, rights & source_url
8. Site Publish   publish.yml -> site/fetch.mjs -> site/build.mjs -> GitHub Pages
                        |  renders real photo caption: "Photo: <credit>" / "फ़ोटो: <credit>"
                        |  renders AI caption: "Illustration made with AI" / "AI से बनाई गई सांकेतिक तस्वीर"
```

| Stage | Script / File | Key Responsibility |
| --- | --- | --- |
| Discovery | `desk/tool.mjs today`, `desk/tool.mjs brief` | Pull RSS + Google Trends, skip live stories & `CI_BLOCKED` hosts, extract text (handles ASP.NET `<form>` on PIB/RBI and Next.js `__NEXT_DATA__` on ET Government). |
| Photo search & download | `desk/photo.mjs`, `desk/tool.mjs photo`, `desk/tool.mjs fetch-photo` | Find real licensed photos (official press releases, Wikipedia→Commons, Commons direct, NASA), download, verify pure-JS dimensions & anti-blank/gradient detail. |
| Validation & push | `desk/tool.mjs send`, `desk/inbox.mjs`, `desk/checks.mjs` | Enforce mandatory cover, anti-blank/gradient check (`jpg800 >= 15,000` bytes and `edgeMean >= 4.0`), attribution fields, source fidelity, and push to `bot/*-<slug>`. |
| Orchestrator final gate | `desk/tool.mjs verify` | Verify local files, valid non-gradient cover, credits, remote branch existence, committed `story.json` + `cover.*`, and no duplicate titles in the batch. |
| CI ingest | `.github/workflows/story-arrived.yml`, `.github/workflows/newsdesk.yml`, `desk/run.mjs` | Re-validate everything from `main` (never executes code from `bot/*` branches); fail closed on missing/blank covers; upload via Worker using ImageMagick (`convert`) with Pillow fallback. |
| Live rendering | `site/build.mjs`, `supabase/migrations/20261231050000_newsroom_8_real_photo_credits.sql` | Store `credit`, `rights`, and `source_url` in `news.media` and display clickable attribution links under every real photo. |

---

## 2. Real-Photo-First & Image Credit Policy

### Priority Order (strictly enforced)
1. **Official press release photo** (`press_release` or `public_domain` for NASA) from `official_sources` in the brief (`pib.gov.in`, `isro.gov.in`, `nasa.gov`). Pass `--official <url>` to `node desk/tool.mjs photo`.
2. **Wikimedia Commons via Wikipedia search** (`creative_commons` or `public_domain`) using `node desk/tool.mjs photo "<specific subject>"` (avoids Commons CirrusSearch throttling; automatically filters out NC/ND/fair-use, logos, flags, maps, portraits, and small images).
3. **NASA Images API** (auto-queried by `desk/tool.mjs photo` for space, science, weather, earth, rocket, satellite, ISRO, NASA topics).
4. **AI fallback (`generate_image`)** — **ONLY** after **2 targeted real-photo searches** return no relevant, clean, watermark-free photograph. Generate a wide `16:9` editorial scene (`No text, no letters, no numbers, no logos, no flags, no maps, no human faces`), copy it to `desk/inbox/<slug>/cover.png`, inspect it with `view_file`, and set `picture_rights: "ai_generated"`.

### Mandatory Visual Inspection
Every writer **must** open `desk/inbox/<slug>/cover.<ext>` with `view_file` before sending to confirm:
- It actually depicts the story subject (not an unrelated city, wrong bank, generic smog, or weird artifact).
- It has no watermarks, stock stamps, readable gibberish text, or deformed faces.
- It is a real photograph or detailed editorial illustration — never a blank or gradient image.

### Required `story.json` Attribution Fields
```json
"picture": "One clear English sentence describing what the cover shows.",
"picture_hi": "वही बात आसान हिंदी में।",
"picture_rights": "creative_commons | public_domain | press_release | permission | own | ai_generated",
"picture_credit": "Photographer Name / Wikimedia Commons (CC BY-SA 4.0)",
"picture_source_url": "https://commons.wikimedia.org/wiki/File:Example.jpg"
```
- `creative_commons`, `public_domain`, and `press_release` **require** a valid `https://` `picture_source_url`.
- `ai_generated` uses `"picture_credit": "TKS News (AI illustration)"` and `"picture_source_url": ""`.
- `site/build.mjs` automatically displays:
  - Real photo: `Photo: <a href="source_url">credit</a>` / `फ़ोटो: <a href="source_url">credit</a>`
  - AI fallback: `Illustration made with AI` / `AI से बनाई गई सांकेतिक तस्वीर`

### Absolute Bans
- **NEVER** send a story without a cover image.
- **NEVER** generate or save blank, solid-color, or smooth synthetic gradient images (PIL/ImageMagick/canvas placeholders are strictly forbidden and rejected by both `tool.mjs` and `inbox.mjs`).
- **NEVER** scrape copyrighted news-publisher photos (Times of India, Hindu, NDTV, HT, Getty, Reuters, AP, PTI) or watermarked stock images.

---

## 3. Reliable vs CI-Blocked Publishers

| Status | Publishers |
| --- | --- |
| **Reliable on CI** | The Hindu, Hindustan Times, Mint, India Today, BBC News, BusinessLine, Deccan Herald, The Free Press Journal, The Economic Times (incl. ET Government), NDTV / NDTV Profit, Press Information Bureau (`pib.gov.in`), Reserve Bank of India (`rbi.org.in`), ISRO (`isro.gov.in`) |
| **Avoid in fallback searches (`CI_BLOCKED` — WAF 403 on GitHub Actions)** | The Times of India (`timesofindia.indiatimes.com`), The Indian Express (`indianexpress.com`), Business Standard (`business-standard.com`) |

`desk/tool.mjs today` skips `CI_BLOCKED` URLs automatically. `desk/tool.mjs brief` warns if you pass one. In offline/blind mode, `desk/tool.mjs send` refuses `CI_BLOCKED` sources outright so doomed 403 branches are never pushed.

---

## 4. Orchestrator Supervision & Anti-Loop Management Protocol

The Orchestrator is **responsible for the entire batch outcome** — not just launching subagents and reading their final lines.

### Preparation
- Always prepare **`target + 2` briefs** in `desk/today/` before dispatching writers (e.g., 6 briefs for a 4-story daily run; 7 briefs for a 5-story extra batch) so you have clean backup stories ready if a brief fails source checks or duplicates an existing story.
- Keep a live tracking table in your working notes for every writer:
  `conversationId | brief | slug | status (running/sent/blocked/replaced) | redirectCount (max 1)`

### Writer Escalation Rule
Writers cap themselves at **2 retries per step**. If still failing or blocked, they stop immediately and reply:
`BLOCKED | <slug or brief> | <exact error>`

### When a Writer Reports `BLOCKED`, Fails, or Appears Stuck
1. Check `manage_subagents` (`list`) only if a writer is unresponsive (never poll in a loop — wait for reactive wakeups when running normally).
2. Classify the error using the **Error Recovery Playbook** below.
3. Send **one** concrete corrective directive via `send_message` to that writer's `conversationId` — name the exact command, alternate source URL, better photo search query, fallback instruction, or backup brief path `desk/today/<k>.md`.
4. **Hard loop-breaker (`redirectCount <= 1`):** Each writer gets **at most 1 redirection**. If a writer still fails, loops on the same command, or ignores the directive after 1 redirection:
   - Kill or stop waiting on that writer if still spinning (`manage_subagents` `kill`).
   - Reassign a backup brief to a fresh `self` subagent (or complete that single story directly as Orchestrator).

### Error Recovery Playbook

| Error / Symptom | Root Cause | Orchestrator Corrective Action |
| --- | --- | --- |
| `Missing cover image` | Writer tried to send without cover | Redirect: run `node desk/tool.mjs photo "<query>"` -> `fetch-photo` -> `view_file`, or if 2 targeted real-photo searches failed, call `generate_image` (16:9), copy artifact to `desk/inbox/<slug>/cover.png`, inspect, and resend. |
| `looks blank or like a plain color gradient` | Placeholder or low-detail synthetic PNG/JPEG was saved | Reject immediately. Direct writer to delete the bad file, download a real photo via `photo` + `fetch-photo` (or `generate_image` 16:9 ONLY if no real photo matches), verify with `view_file`, and resend. |
| `picture_rights` / `picture_credit` / `picture_source_url` missing | Attribution omitted in `story.json` | Provide the exact missing field format matching the downloaded candidate's output from `desk/tool.mjs photo` (or `"ai_generated"` + `"TKS News (AI illustration)"` + `""`). |
| Wrong photo subject / watermark seen in `view_file` | Generic query matched wrong entity | Give the writer a more specific noun query (e.g. `"ISRO GSLV rocket Sriharikota"` instead of `"India rocket"`, `"Mumbai cricket stadium"` instead of `"sports"`) or authorize `generate_image` fallback if no clean photo matches. |
| `403` / `Fewer than two sources could be read` / `CI_BLOCKED` | Publisher WAF blocks CI/Node fetch | Do one targeted web search for the same story on a reliable publisher (`The Hindu`, `Mint`, `Hindustan Times`, `India Today`, `BBC News`, `Deccan Herald`, `BusinessLine`, `Free Press Journal`), build a replacement brief with `node desk/tool.mjs brief`, and redirect — OR swap to a backup brief. |
| `only 0 letters readable` on official/ET page | Unusual page wrapper | Check whether `desk/run.mjs` already handles it (PIB/RBI `<form>` and ET `__NEXT_DATA__` are supported). If still unreadable, swap in a reliable secondary publisher URL. |
| `We already have this story` | Duplicate of recent live story | Do **not** rewrite the headline to sneak past dedupe. Swap immediately to a backup brief `desk/today/<k>.md`. |
| Figure/name mismatch in `desk/checks.mjs` | Writer rounded a number, translated a unit, or added memory | Direct writer to remove or replace the exact flagged figure/name with verbatim text from the brief, and resend once. |
| SEO point (`title`/`summary`/`tags` warning) | Asked once on first `send` | Tell writer to tighten headline/summary/Hindi tag once, then resend (passes on second send). |
| `could not be pushed` | Transient git/network issue | Retry the exact `git push origin <commit>:refs/heads/bot/...` printed by `tool.mjs` once. If auth fails, stop and report to owner. |
| `node desk/tool.mjs photo` returns 0 hits | Query too narrow or niche | Direct 1 broader/object/place query (e.g. `"Delhi winter fog avenue"` or `"Indian railway station"`). If still 0 hits, authorize `generate_image` fallback (16:9). |

### Mandatory Final Verification Gate
After all writers report back, the Orchestrator **must** run:
```bash
node desk/tool.mjs verify <slug1> <slug2> ...
```
- Every story reported as `SENT` must print `OK <slug> | bot/... | <provenance>`.
- If any slug prints `FAIL`, fix it (or replace with a backup brief and re-run `verify`) before writing the final report.
- Never end a run while claiming a story is `SENT` if `verify` did not print `OK` for it.

---

## 5. Debugging Live CI / Site Issues (Owner Maintenance)

When the owner asks what went wrong with an automated run or published article:
1. Check recent workflow runs:
   `gh run list --limit 15`
2. Inspect the latest `AI desk` log:
   `gh run view <run-id> --log | grep -E "not taken|kept as a draft|published|cover|Drawing|error|403|0 letters"`
3. Inspect what was actually pushed to a story branch:
   `git fetch --no-tags --depth=1 origin +refs/heads/bot/<branch>:refs/remotes/origin/bot/<branch>`
   `git ls-tree -r -l origin/bot/<branch> desk/inbox/`
4. Check live article hero `<figure class="hero">` HTML and RSS feed:
   `curl -sS https://news.thekisanstore.in/en/news/<slug>/ | grep -oE '<figure class="hero">.*?</figure>'`
   `curl -sS https://news.thekisanstore.in/en/feed.xml | head -n 40`
5. Never touch `admin/`, `site/`, `supabase/`, `.github/`, or `desk/*.mjs` during a story-writing run — only when the owner explicitly asks to fix site/automation code.
