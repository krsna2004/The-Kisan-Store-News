# Write one story

You get one brief (or 2+ CI-readable authentic source URLs from the 24 approved sources — or 1 official page). Read the **full article text** once (if you only have URLs on a restricted VM, read them completely with `google:browse` — **never write from search snippets**). Then do these three steps and stop.

**Anti-loop rule:** You may retry or fix any step **at most 2 times**. If still blocked after 2 tries, **stop immediately** and reply:
`BLOCKED | <slug or brief> | <exact error>`
The orchestrator will redirect you or swap in a backup brief. Do NOT spin.

---

## 1. Cover (real licensed/official photo FIRST, AI fallback ONLY if none found)

Choose a short, lowercase English slug first (4 to 8 words with hyphens, e.g. `isro-plans-14-launches-2027`).

### Step 1A — Search real licensed & official photos (required first, up to 3 targeted searches)
Run up to **3 targeted searches** using concrete subject/institution/location/object nouns (if the brief lists `official_sources`, pass `--official <url>` on search 1):

```bash
node desk/tool.mjs photo "<specific subject query>" [--official <official_url>]
```

Try progressively broader queries if needed:
1. Exact entity/event (`"Maharashtra Cricket Association Stadium Pune"` or `"Vande Bharat Express train"`)
2. Institution/venue/city (`"Pune cricket stadium floodlights"` or `"New Delhi railway station"`)
3. Concrete subject/object (`"Indian railway passenger train"` or `"digital payment smartphone QR"`)

- The photo must show the person, place or thing the headline names. A building of another organisation, a random road or an empty hall does not count: use an AI illustration instead. The `picture` sentence says only what is visible, using the headline’s own words for it; never add a name the photo does not show.
- Pick the candidate that genuinely depicts the story subject (avoid unrelated buildings, vintage 1911 archival shots, logos, kits/jerseys, diagrams, or wrong entities).
- Download it:
  ```bash
  node desk/tool.mjs fetch-photo <slug> "<image_url>"
  ```
- Open the saved `desk/inbox/<slug>/cover.<ext>` with `view_file` to visually verify:
  - Matches the story subject.
  - No watermarks, stock text stamps, or garbled elements.
  - Clean landscape composition.
- Copy the candidate's exact attribution into `story.json`:
  - `"picture_rights"`: exact `rights=` value printed (`press_release`, `creative_commons`, or `public_domain`)
  - `"picture_credit"`: exact `credit="..."` value printed
  - `"picture_source_url"`: exact `source_url=...` value printed

### Step 1B — AI fallback (ONLY if 3 targeted real-photo searches return no matching clean photo)
Call `generate_image` (`AspectRatio: "16:9"`):

> Premium editorial news cover illustration, realistic 3D render, soft studio light, rich deep colours, clean uncluttered background, one clear subject slightly right of centre, wide 16:9. No text, no letters, no numbers, no logos, no flags, no maps, no human faces. Scene: …

The scene shows objects or a place representing the story, never a real person (for cricket, an empty stadium).
Copy the generated PNG/JPEG artifact into `desk/inbox/<slug>/cover.png`, inspect it with `view_file` (regenerate once only if it shows readable letters, faces, or looks broken/blank), and set in `story.json`:
- `"picture_rights": "ai_generated"`
- `"picture_credit": "TKS News (AI illustration)"`
- `"picture_source_url": ""`

### Hard bans (enforced by `desk/tool.mjs` and CI)
- **NEVER** send a story without a cover image.
- **NEVER** copy or recycle any file from `desk/covers/` (blocked by SHA-256 check).
- **NEVER** create, script, or save a blank, solid-color, or synthetic color gradient image.
- **NEVER** scrape copyrighted news-site/wire photos (Reuters, AP, Getty, BBC, NYT, TOI, The Hindu, NDTV, etc.) or watermarked stock images.

---

## 2. Story

Save `desk/inbox/<slug>/story.json` in one go:

```json
{
  "section": "india | business | technology | sports | entertainment | viral",
  "sources": ["2+ full article URLs from different CI-readable authentic sources, or 1 official page"],
  "tags": ["4 to 7: main entity, subject matching site/topics.json (e.g. Cricket, AI, Space, Railways, Banking and UPI, Weather, Farming), and at least one in Hindi"],
  "picture": "One English sentence saying what the cover shows.",
  "picture_hi": "वही बात आसान हिंदी में।",
  "picture_rights": "creative_commons | public_domain | press_release | permission | own | ai_generated",
  "picture_credit": "Exact credit from tool.mjs photo, or TKS News (AI illustration)",
  "picture_source_url": "https://commons.wikimedia.org/wiki/File:... (or empty string ONLY for ai_generated)",
  "en": {
    "title": "",
    "summary": "",
    "key": ["3 or 4 lines"],
    "intro": "",
    "parts": [
      { "heading": "", "text": ["one or two short paragraphs"], "list": ["**Name**: detail"] },
      { "heading": "", "text": [""], "table": { "head": ["", ""], "rows": [["", ""]] } }
    ],
    "next": { "heading": "", "text": "" }
  },
  "hi": { "same shape as en, with the exact same number of parts" }
}
```

`list`, `table`, and `next` are optional: use a list or table only for several items or figures, never repeating its paragraphs. Table cells hold one plain figure or a short phrase of up to 16 words (longer rows are shown as a list); every column is filled, at most 20 rows, and no “3 times” or “3 गुना”. Add `next` only for a concrete next step, such as a date, a match or a decision still to come; a line that only says things continue is left out. 3 parts are enough.

- **Approved sources only.** Cite only the **24 authentic sources** (requiring at least **2 different CI-readable** sources: BBC News, The New York Times, PBS NewsHour, Deutsche Welle, The Christian Science Monitor, The Guardian, NPR, France 24, Al Jazeera, El País, NBC News, CNN, Fox News, NDTV, The Hindu) or **1 official primary page** (`pib.gov.in`, `rbi.org.in`, `isro.gov.in`, `bcci.tv`, `icc-cricket.com`, `nasa.gov`). Never pass section homepages (`/entertainment`, `/india`) or `/videos/` / `/live-news/` URLs.
- **Official notice** (the brief has one official page): name the office that issued it in the title or summary. Give every date, amount and condition exactly as the release does. Say that applications are open, or where to apply, only if the release says so.
- **Only what the sources say.** Copy every name and figure exactly, never rounded. Nothing from memory, no opinion, no guess. If sources disagree, leave it out or name who says what.
- **Reach-optimized Title:** exact event, no question, no clickbait, 45–90 letters in English and 35–90 in Hindi. Put the main searchable name in the **first 55–60 letters** (Google cuts the rest). Any figure in the English title must appear in 2 sources (unless 1 official source).
- **Plans and claims stay plans and claims** in the title too ("proposes", "plans to", "the makers say").
- **Your own words.** Never more than 6 words in a row from a source, apart from names.
- **English:** 250–400 words, short sentences, active voice, sentence-case headings, key figure/name in `**bold**`. No links, no HTML.
- **Hindi:** natural everyday newspaper Hindi, not word-for-word translation. Digits 0–9, money as `₹18 करोड़`, names in Devanagari. `RBI`, `ISRO`, `AI`, `T20` may stay. Never `Rs`, `crore`, `lakh`, `million` in Latin letters.
- **Topic-hub tags:** Include relevant bilingual tags from `site/topics.json` (`Cricket`/`क्रिकेट`, `AI`/`एआई`, `Space`/`अंतरिक्ष`, `Defence`/`रक्षा`, `Banking and UPI`/`बैंक और UPI`, `Railways`/`रेलवे`, `Weather`/`मौसम`, `Farming`/`खेती-किसानी`, `Bollywood`/`बॉलीवुड`, `Smartphones`/`स्मार्टफ़ोन`, etc.).

---

## 3. Send

```bash
node desk/tool.mjs send <slug>
```

If your message ends with `--extra` or `--draft`, append the exact same flag: `node desk/tool.mjs send <slug> --extra` (or `--draft`).

It checks cover existence, dimensions, anti-blank/gradient quality, `desk/covers/` reuse ban, image attribution fields, duplicate live/`origin/bot/*` stories, 24-source allowlist, CI-readability, article URL validity, facts/figures/names (plus full offline checks when VM egress is restricted), Hindi rules, and SEO rules, then pushes `bot/{news|extra|draft}-<slug>`.
- If it prints `NOT SENT`, mend only the listed items and send once more.
- Points about Google (title, summary, tags) are asked once and never drop a story.
- If it fails a second time, **stop** and reply: `BLOCKED | <slug> | <exact error>`.

On success, reply with **one line**:
`<English title> | SENT | <slug> | cover: REAL (<picture_credit>)` (or `cover: AI fallback`).
