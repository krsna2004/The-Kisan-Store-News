# Write one story

You get one brief (or 2 reliable source links). Read it once. Do no extra story research. Then do these three steps and stop.

**Anti-loop rule:** You may retry or fix any step **at most 2 times**. If still blocked after 2 tries, **stop immediately** and reply:
`BLOCKED | <slug or brief> | <exact error>`
The orchestrator will redirect you or swap in a backup brief. Do NOT spin.

---

## 1. Cover (real licensed photo FIRST, AI fallback ONLY if none found)

Choose a short, lowercase English slug first (4 to 8 words with hyphens, e.g. `isro-plans-14-launches-2027`).

### Step 1A — Search real licensed photos (required first)
Run up to **2 targeted searches** using concrete subject/location/object nouns (if the brief lists `official_sources`, pass `--official <url>` on search 1):

```bash
node desk/tool.mjs photo "<specific subject query>" [--official <official_url>]
```

- Pick the candidate that genuinely depicts the story subject (avoid generic/unrelated images, logos, diagrams, or wrong entities).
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

### Step 1B — AI fallback (ONLY if 2 real-photo searches return no matching clean photo)
Call `generate_image` (`AspectRatio: "16:9"`):

> Premium editorial news cover illustration, realistic 3D render, soft studio light, rich deep colours, clean uncluttered background, one clear subject slightly right of centre, wide 16:9. No text, no letters, no numbers, no logos, no flags, no maps, no human faces. Scene: …

The scene shows objects or a place representing the story, never a real person (for cricket, an empty stadium).
Copy the generated PNG/JPEG artifact into `desk/inbox/<slug>/cover.png`, inspect it with `view_file` (regenerate once only if it shows readable letters, faces, or looks broken/blank), and set in `story.json`:
- `"picture_rights": "ai_generated"`
- `"picture_credit": "TKS News (AI illustration)"`
- `"picture_source_url": ""`

### Hard bans (enforced by `desk/tool.mjs` and CI)
- **NEVER** send a story without a cover image.
- **NEVER** create, script, or save a blank, solid-color, or synthetic color gradient image (PIL/ImageMagick/HTML placeholders are strictly forbidden and rejected).
- **NEVER** scrape copyrighted news-site photos or watermarked stock images.

---

## 2. Story

Save `desk/inbox/<slug>/story.json` in one go:

```json
{
  "section": "india | business | technology | sports | entertainment | viral",
  "sources": ["the addresses from the brief"],
  "tags": ["4 to 7: the main names, the subject in one word such as Cricket or AI, and at least one of them again in Hindi"],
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

`list`, `table`, and `next` are optional: use a list or table only for several items or figures, never repeating its paragraphs. Table cells hold one plain figure; 3 parts are enough.

- **Only what the brief says.** Copy every name and figure exactly, never rounded. Nothing from memory, no opinion, no guess. If sources disagree, leave it out or name who says what.
- **Title:** exact event, no question, no clickbait, 45–90 letters in English and 35–90 in Hindi. Main name in the first 60 letters (Google cuts the rest). Any figure in the English title must appear in 2 sources (unless 1 official source).
- **Plans and claims stay plans and claims** in the title too ("proposes", "plans to", "the makers say").
- **Your own words.** Never more than 6 words in a row from a source, apart from names.
- **English:** 250–400 words, short sentences, active voice, sentence-case headings, key figure/name in `**bold**`. No links, no HTML.
- **Hindi:** natural everyday newspaper Hindi, not word-for-word translation. Digits 0–9, money as `₹18 करोड़`, names in Devanagari. `RBI`, `ISRO`, `AI`, `T20` may stay. Never `Rs`, `crore`, `lakh`, `million` in Latin letters.

---

## 3. Send

```bash
node desk/tool.mjs send <slug>
```

If your message ends with `--extra` or `--draft`, append the exact same flag: `node desk/tool.mjs send <slug> --extra` (or `--draft`).

It checks cover existence, dimensions, anti-blank/gradient quality, image attribution fields, facts/figures/names against sources, Hindi rules, and SEO rules, then pushes `bot/{news|extra|draft}-<slug>`.
- If it prints `NOT SENT`, mend only the listed items and send once more.
- Points about Google (title, summary, tags) are asked once and never drop a story.
- If it fails a second time, **stop** and reply: `BLOCKED | <slug> | <exact error>`.

On success, reply with **one line**:
`<English title> | SENT | <slug> | cover: REAL (<picture_credit>)` (or `cover: AI fallback`).
