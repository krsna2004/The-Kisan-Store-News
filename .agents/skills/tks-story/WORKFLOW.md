# TKS News End-to-End Automation Workflow & Orchestrator Playbook

This document gives the **Orchestrator** full visibility into every stage of TKS News (`news.thekisanstore.in`), the **24 authentic sources**, **reach-first selection strategy**, real-photo-first sourcing policy, how failures happen, how to recover from them, and how to supervise writer subagents so they never get stuck in loops.

---

## 1. End-to-End Pipeline Architecture

```text
1. Discovery      node desk/tool.mjs today (or google_search + google:browse + brief)
                        |  writes desk/today/<n>.md (up to 8,000 chars/source, target + 2 briefs)
2. Selection      Orchestrator picks target high-reach diverse stories + 2 backups
                        |  checks live search.json + origin/bot/* + NEVER list + CI_BLOCKED hosts
3. Writing        Parallel self subagents (one per brief, WRITE.md)
                        |  a) Search real licensed/official photo (desk/tool.mjs photo, up to 3 searches)
                        |  b) Download & validate (desk/tool.mjs fetch-photo)
                        |  c) Visually inspect with view_file
                        |  d) AI fallback (generate_image) ONLY after 3 failed real-photo searches
                        |  e) Write desk/inbox/<slug>/story.json (with credits)
4. Local Gate     node desk/tool.mjs send <slug> [--extra | --draft]
                        |  validates cover exists, >= 1000x560, NOT blank/gradient, NOT recycled desk/covers/,
                        |  validates picture_rights + picture_credit + picture_source_url,
                        |  validates 24-source allowlist, >= 2 CI-readable publishers (or 1 official),
                        |  validates no duplicate live/origin bot/* branch, no section homepage/video URL,
                        |  validates facts/figures/names/Hindi/SEO (runs offlineInspect() even when VM is offline)
                        |  commits & pushes isolated branch bot/{news|extra|draft}-<slug>
5. Verify Gate    Orchestrator runs node desk/tool.mjs verify <slug1> <slug2> ...
                        |  confirms local + remote branch has BOTH story.json & valid cover,
                        |  confirms CI-readable approved sources, unique covers, & no batch duplicates
6. GitHub CI      story-arrived.yml -> newsdesk.yml (runs desk/run.mjs + desk/inbox.mjs on main)
                        |  strips tracking query params (robots.txt safe), browser-UA fallback on 401/403/406/429/timeout,
                        |  12 MB HTML cap, 30,000-char article extraction, anti-gradient check,
                        |  only logs fresh failures (< 30 min) to news.desk_log
7. Backend & DB   Cloudflare Worker (/desk/picture, /desk/story) -> Supabase (news.media, news.articles)
                        |  migration 20261231050000 stores real credit, rights & source_url
8. Site Publish   publish.yml -> site/fetch.mjs -> site/build.mjs -> GitHub Pages
                        |  renders real photo caption: "Photo: <credit>" / "फ़ोटो: <credit>" (no double period)
                        |  renders AI caption: "Illustration made with AI" / "AI से बनाई गई सांकेतिक तस्वीर"
```

| Stage | Script / File | Key Responsibility |
| --- | --- | --- |
| Discovery | `desk/tool.mjs today`, `desk/tool.mjs brief` | Pull RSS + CNN news sitemap + Google Trends India from the 24 authentic sources, deduplicate against ALL live stories (`/en/search.json`) and recent `origin/bot/*` branches, score by reach/trends/consensus/freshness. |
| Photo search & download | `desk/photo.mjs`, `desk/tool.mjs photo`, `desk/tool.mjs fetch-photo` | Find real licensed/official photos (official press releases, Wikipedia lead photos -> Commons, `filetype:bitmap` Commons direct, NASA), rank by relevance/lead/aspect/recency (penalizing vintage photos & skipping kits/drawings), validate dimensions & anti-blank/gradient detail. |
| Validation & push | `desk/tool.mjs send`, `desk/inbox.mjs`, `desk/checks.mjs` | Enforce mandatory non-recycled cover, attribution, 24-source allowlist, article URLs, `>= 2` CI-readable publishers (or 1 official), offline checks when VM egress is restricted, duplicate checks, source fidelity, and push to `bot/*-<slug>`. |
| Orchestrator final gate | `desk/tool.mjs verify` | Verify local files, valid non-gradient non-recycled unique cover, credits, trusted CI-readable sources, remote branch existence, committed `story.json` + `cover.*`, and no duplicate titles/covers in the batch. |
| CI ingest | `.github/workflows/story-arrived.yml`, `.github/workflows/newsdesk.yml`, `desk/run.mjs` | Re-validate everything from `main` (never executes code from `bot/*` branches); fail closed on missing/blank covers; upload via Worker using ImageMagick (`convert`) with Pillow fallback. |
| Live rendering | `site/build.mjs`, `supabase/migrations/20261231050000_newsroom_8_real_photo_credits.sql` | Store `credit`, `rights`, and `source_url` in `news.media` and display clean clickable attribution links under every real photo. |

---

## 2. Real-Photo-First & Image Credit Policy

### Why We Use Licensed Real & Official Photos (Legal Boundary)
- Real photographs build reader trust and perform better in Google Discover.
- However, **copyrighted news-publisher and wire-agency photos** (Reuters, AP, Getty, AFP, PTI, BBC, NYT, TOI, The Hindu, NDTV, etc.) and watermarked stock images are **strictly prohibited** from being scraped or republished without a license — scraping them creates copyright liability.
- Instead, we legally source genuine, high-resolution, real-world photographs in this strict priority order:

### Priority Order (strictly enforced)
1. **Official press release photo** (`press_release` or `public_domain` for NASA) from `official_sources` in the brief (`pib.gov.in`, `rbi.org.in`, `isro.gov.in`, `nasa.gov`, `esa.int`, `un.org`, `who.int`, `imf.org`, `worldbank.org`, `whitehouse.gov`, `gov.uk`, `europa.eu`). Pass `--official <url>` to `node desk/tool.mjs photo`.
2. **Wikipedia lead photo & Wikimedia Commons bitmap search** (`creative_commons` or `public_domain`) using `node desk/tool.mjs photo "<specific subject>"` (uses `filetype:bitmap`, ranks official/lead/keyword-matching modern landscape photos highest, penalizes vintage 1800s–1980s images, and filters out NC/ND/fair-use, logos, flags, maps, kits/trousers/jerseys, and drawings).
3. **NASA Images API** (auto-queried for space, science, astronomy, aviation, climate, weather, storm, ocean, earth, rocket, satellite, ISRO, NASA topics).
4. **AI fallback (`generate_image`)** — **ONLY** after **3 targeted real-photo searches** (exact entity -> institution/venue/city -> concrete object/scene) return no relevant, clean, watermark-free photograph. Generate a wide `16:9` editorial scene (`No text, no letters, no numbers, no logos, no flags, no maps, no human faces`), copy it to `desk/inbox/<slug>/cover.png`, inspect it with `view_file`, and set `picture_rights: "ai_generated"`.

### Mandatory Visual Inspection
Every writer **must** open `desk/inbox/<slug>/cover.<ext>` with `view_file` before sending to confirm:
- It actually depicts the story subject (not an unrelated city, wrong bank, vintage 1911 photo, jersey/kit graphic, or weird artifact).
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
- **NEVER** recycle or copy any image from `desk/covers/` (enforced by SHA-256 check in `tool.mjs send` and `verify`).
- **NEVER** reuse the same `picture_source_url` or cover file across two stories in one batch.
- **NEVER** generate or save blank, solid-color, or smooth synthetic gradient images.
- **NEVER** scrape copyrighted news-publisher/wire photos or watermarked stock images.

---

## 3. Approved 24 Authentic Sources & CI Readability

Only the **24 owner-approved authentic sources** (plus official primary agencies `pib.gov.in`, `rbi.org.in`, `isro.gov.in`, `bcci.tv`, `icc-cricket.com`, `nasa.gov`) are allowed in `TRUSTED` and `story.json`. Sibling domains map to one canonical publisher name (e.g., `ndtv.com`, `ndtvprofit.com`, and `gadgets360.com` all count as `NDTV`; `thehindu.com`, `thehindubusinessline.com`, and `sportstar.thehindu.com` all count as `The Hindu`) so two pages from the same group never count as two independent sources.

| Group | Authentic Sources | CI Status & Usage |
| --- | --- | --- |
| **15 CI-Readable Authentic Sources** (use >= 2 per story) | 1. **BBC News** (`bbc.com`, `bbc.co.uk`) · 2. **The New York Times** (`nytimes.com`) · 3. **PBS NewsHour** (`pbs.org`) · 4. **Deutsche Welle** (`dw.com`) · 5. **The Christian Science Monitor** (`csmonitor.com`) · 6. **The Guardian** (`theguardian.com`) · 7. **NPR** (`npr.org`) · 8. **France 24** (`france24.com`) · 9. **Al Jazeera** (`aljazeera.com`) · 10. **El País** (`elpais.com`) · 11. **NBC News** (`nbcnews.com`) · 12. **CNN** (`cnn.com`) · 13. **Fox News** (`foxnews.com`, `foxbusiness.com`) · 14. **NDTV** (`ndtv.com`, `ndtvprofit.com`, `gadgets360.com`) · 15. **The Hindu** (`thehindu.com`, `thehindubusinessline.com`, `sportstar.thehindu.com`) | Readable on GitHub Actions CI. `desk/run.mjs` strips tracking query params (fixes Al Jazeera `robots.txt`), retries with Chrome UA on `401/403/406/429`/timeout (fixes NPR), and supports 12 MB pages (fixes CNN). |
| **9 Discovery-Only / WAF-Blocked / Paywalled Authentic Sources** (`CI_BLOCKED`) | 16. **Reuters** (`reuters.com`) · 17. **Associated Press** (`apnews.com`) · 18. **The Wall Street Journal** (`wsj.com`) · 19. **Financial Times** (`ft.com`) · 20. **The Economist** (`economist.com`) · 21. **Bloomberg** (`bloomberg.com`) · 22. **Press Trust of India** (`ptinews.com`) · 23. **The Times of India** (`timesofindia.indiatimes.com`) · 24. **Dainik Bhaskar** (`bhaskar.com`, `bhaskarenglish.in`) | RSS feeds boost cluster scoring when available, and their URLs are trusted **only as an extra citation alongside 2 CI-readable authentic sources (or 1 official page)**. Never rely on them alone! |
| **Official Primary Agencies** (1 page alone is sufficient) | `pib.gov.in`, `rbi.org.in`, `isro.gov.in`, `bcci.tv`, `icc-cricket.com`, `nasa.gov` | Official releases carry primary authority (`OFFICIAL` regex). |

Note: Publishers NOT on this list (e.g., Hindustan Times, Mint, India Today, Indian Express, Economic Times, ANI, Business Standard, Deccan Herald, Free Press Journal) are **rejected** by `shapeProblems()`, `tool.mjs send`, `tool.mjs verify`, and CI.

---

## 3B. Reach & Traffic Selection Strategy

Pick stories that genuinely drive search, Google Discover, WhatsApp shares, and repeat readers on `news.thekisanstore.in`:
1. **Google Trends India (`+8` score)**: Always inspect `trending` labels from `node desk/tool.mjs today`.
2. **Everyday Utility & Pocket Impact (`high-reach`, `+4` score)**: RBI/UPI/EPFO/tax rules, gold/silver, railways/Vande Bharat/metro, IMD weather/monsoon/cold-wave/cyclone alerts, farming/MSP/PM-Kisan, smartphones/5G/Jio/Airtel/BSNL, EVs, visa/jobs/salary.
3. **High-CTR Global & Tech Stories**: Major AI releases (OpenAI, Gemini, ChatGPT, Nvidia, Microsoft, Apple, Google), ISRO/NASA space milestones, cyber-safety/fraud alerts affecting users.
4. **Sports, Entertainment & Viral**: Cricket (India/IPL/WPL/ICC/T20/ODI/Test), chess/badminton/Olympics milestones, blockbuster Bollywood/box-office/OTT releases, Guinness records, uplifting viral stories.
5. **Topic-Hub Synergy**: Tag stories with exact bilingual terms matching `site/topics.json` (e.g., `Cricket`/`क्रिकेट`, `AI`/`एआई`, `Space`/`अंतरिक्ष`, `Banking and UPI`/`बैंक और UPI`, `Railways`/`रेलवे`, `Weather`/`मौसम`, `Farming`/`खेती-किसानी`) so stories automatically feed `/topic/<slug>/` hubs and internal `autoLink` "Read also" recommendations.
6. **Headline CTR Rule**: Put the primary searchable name/entity in the first **55–60 characters** of both English and Hindi headlines (Google truncates longer headlines).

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
3. Send **one** concrete corrective directive via `send_message` to that writer's `conversationId` — name the exact command, alternate CI-readable authentic source URL, better photo search query, fallback instruction, or backup brief path `desk/today/<k>.md`.
4. **Hard loop-breaker (`redirectCount <= 1`):** Each writer gets **at most 1 redirection**. If a writer still fails, loops on the same command, or ignores the directive after 1 redirection:
   - Kill or stop waiting on that writer if still spinning (`manage_subagents` `kill`).
   - Reassign a backup brief to a fresh `self` subagent (or complete that single story directly as Orchestrator).

### Error Recovery Playbook

| Error / Symptom | Root Cause | Orchestrator Corrective Action |
| --- | --- | --- |
| `unapproved publisher(s)` | Source outside the 24 authentic sources | Replace immediately with 2 full article URLs from the 15 CI-readable authentic sources (or 1 official page). |
| `Fewer than 2 CI-readable authentic sources` / `403` | Used `CI_BLOCKED` host(s) (Reuters, AP, WSJ, FT, Economist, Bloomberg, PTI, TOI, Dainik Bhaskar) alone | Search for the same story on the 15 CI-readable authentic sources (`BBC News`, `The Hindu`, `NDTV`, `The Guardian`, `DW`, `France 24`, `Al Jazeera`, `NPR`, `PBS`, `NYT`, `NBC`, `CNN`, `Fox`, `El País`, `CSM`) or official PIB/RBI/ISRO/NASA. Build replacement brief via `brief` (or `google:browse` if VM egress is restricted). |
| `section homepage or video/live URL` | Passed `/entertainment`, `/india`, `/videos/`, `/live-news/` etc. | Replace with the exact individual article URL containing full readable text. |
| VM restricted egress (`This computer cannot open the sources directly`) | Local VM cannot fetch external news URLs directly | Use `google_search` + **`google:browse`** to read the **FULL article text** from 2 CI-readable authentic sources and save them in `desk/today/<n>.md` before dispatching/resuming. Never write from search snippets! |
| `Missing cover image` | Writer tried to send without cover | Redirect: run up to 3 targeted searches (`node desk/tool.mjs photo "<query>"` -> `fetch-photo` -> `view_file`), or if all 3 yield no matching clean photo, call `generate_image` (16:9), copy artifact to `desk/inbox/<slug>/cover.png`, inspect, and resend. |
| `recycled cover from desk/covers/...` or `duplicate cover image` | Writer copied an old file from `desk/covers/` or reused one photo across stories | Reject immediately. Search a fresh matching photo via `node desk/tool.mjs photo "<specific query>"` (or AI fallback after 3 failed searches). |
| `looks blank or like a plain color gradient` | Placeholder or low-detail synthetic PNG/JPEG was saved | Reject immediately. Delete the bad file, fetch a real photo (or `generate_image` 16:9 only after 3 failed real-photo searches), verify with `view_file`, and resend. |
| `picture_rights` / `picture_credit` / `picture_source_url` missing | Attribution omitted in `story.json` | Provide the exact fields printed by `desk/tool.mjs photo` (or `"ai_generated"` + `"TKS News (AI illustration)"` + `""`). |
| Wrong photo subject / vintage photo / watermark seen in `view_file` | Generic query matched wrong entity | Give a concrete noun query (e.g. `"Maharashtra Cricket Association Stadium Pune"` or `"Vande Bharat Express train platform"`). After 3 failed searches, authorize `generate_image` fallback (16:9). |
| `Duplicate of an already covered story` / `Branch already exists` | Live story (`/en/search.json`) or recent `origin/bot/*` branch already covers it | Do **not** rewrite the headline to sneak past dedupe. Swap immediately to a backup brief `desk/today/<k>.md`. |
| Figure/name mismatch in `desk/checks.mjs` | Writer rounded a number, translated a unit, or added memory | Direct writer to replace/remove the exact flagged figure or name using verbatim text from the brief, and resend once. |
| SEO point (`title`/`summary`/`tags` warning) | Asked once on first `send` | Tell writer to tighten headline/summary/Hindi tag once, then resend (passes on second send). |
| `could not be pushed` | Transient git/network issue | Retry the exact `git push origin <commit>:refs/heads/bot/...` printed by `tool.mjs` once. If auth fails, stop and report to owner. |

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
   `gh run view <run-id> --log | grep -E "not taken|kept as a draft|published|cover|error|403|0 letters"`
3. Test live discovery on GitHub Actions CI:
   `gh workflow run newsdesk.yml -f mode=today`
4. Inspect what was actually pushed to a story branch:
   `git fetch --no-tags --depth=1 origin +refs/heads/bot/<branch>:refs/remotes/origin/bot/<branch>`
   `git ls-tree -r -l origin/bot/<branch> desk/inbox/`
5. Check live article hero `<figure class="hero">` HTML and RSS feed:
   `curl -sS https://news.thekisanstore.in/en/news/<slug>/ | grep -oE '<figure class="hero">.*?</figure>'`
   `curl -sS https://news.thekisanstore.in/en/feed.xml | head -n 40`
6. Never touch `admin/`, `site/`, `supabase/`, `.github/`, or `desk/*.mjs` during a story-writing run — only when the owner explicitly asks to fix site/automation code.
