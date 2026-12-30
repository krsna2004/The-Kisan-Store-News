# TKS News

A Hindi and English news site at news.thekisanstore.in, with its own newsroom. It is separate from The Kisan Store’s shop site.

| Part | Where it runs | What it does |
| --- | --- | --- |
| Public site | GitHub Pages | Plain files built from published stories. No login, no cookies; daily visit totals are counted without names. |
| Newsroom backend and admin panel | A Cloudflare Worker, `kisan-store-news-admin` | Sign-in, writing, review, scheduling, publishing, pictures, staff, backups. |
| Database, accounts, pictures | A Supabase project of its own, `kisan store news` | Holds everything and enforces who may do what. |

The front page has moving top stories, a numbered trending list, the latest stories, and weather for 32 cities. **For you** (`/for-you/`) orders stories on the reader’s own device. It is on from the first visit, except in browsers that send Do Not Track or Global Privacy Control; readers switch it off, choose topics and pick the light or dark (pure black) theme on the **Settings** page (`/settings/`). The **Readers** tab in the panel shows daily totals and compares readers with For you on against a 1 in 10 test group. The privacy page in `site/build.mjs` says what is kept: change it together with any change to that. Editors choose the top and trending stories in the panel under **Front page**. Left empty, breaking and newest stories fill those places.

A story goes: draft, review, then published or scheduled. Every 15 minutes GitHub asks the newsroom whether anything changed and rebuilds the site if so. GitHub can run that late, so allow about half an hour.

## Going live, once

1. **GitHub, Settings, Pages:** set Source to **GitHub Actions**. Keep the custom domain and tick Enforce HTTPS.
2. **Supabase, project `kisan store news`, Authentication, Sign In / Providers:** turn off **Confirm email** and save. Sign-up stays closed: the database refuses every new account without an invite.
3. **Cloudflare, Workers & Pages, Create:** import this repository, keep the name `kisan-store-news-admin`, leave the build command empty and deploy. Then add two secrets under Settings, Variables and Secrets: `SUPABASE_URL` and `SUPABASE_KEY` (the publishable key, never the secret one).
4. Put the Worker’s address in `site/config.json`.
5. In the Supabase SQL editor run `select news.owner_setup('you@example.com', 'Your Name');`. Open `https://<worker address>/#join=<the code it prints>` within 48 hours, choose a password and set up the authenticator app.

Optional: a `GITHUB_TOKEN` secret in Cloudflare makes publishing reach the site in minutes. Use a fine-grained token for this repository only, with **Actions: read and write** and nothing else.

## The AI desk

Gemini writes the stories in Google Antigravity, and this repository publishes them. The way from headline to live page is four steps:

1. **Find.** `node desk/tool.mjs today` reads the headlines of the big publishers and Google Trends, opens the pages of the strongest stories at the same time and saves a short brief for each. No AI.
2. **Write.** The agent picks 4 and starts one helper for each, all at once (`.agents/skills/tks-story`). A helper reads its brief, writes the story in Hindi and English and makes the cover.
3. **Send.** `node desk/tool.mjs send` compares the story with its sources and pushes it as plain data on a branch of its own, `bot/news-<slug>`. No AI, password or key.
4. **Publish.** `story-arrived.yml` rings the bell, and `newsdesk.yml` runs from the main branch. It never runs anything from the story's branch. `desk/inbox.mjs` does the same comparison once more, because a branch cannot vouch for itself, and publishes the story. One that fails stays in the drafts with a note. The site is rebuilt right after.

The comparison is plain code: two readable pages from publishers in `TRUSTED` (or one official page), every figure and English name in those pages, the figure in the headline in two of them, no copied sentences, no plan told as a fact in the headline, proper Hindi, and no subject from `NEVER`. Both lists are in `desk/sources.mjs`. It does not understand meaning, so a wrong statement without a wrong figure or name can pass.

It works only while the switch under **AI desk** in the admin panel is on. The daily run (an Antigravity message that starts with "Daily run") is held to the number of stories a day set there. Stories you ask Antigravity for yourself, with any other message, are your own: `send <slug> --extra` puts them on `bot/extra-<slug>` and they go out at once, outside that number, and `--draft` puts them on `bot/draft-<slug>` to wait in the drafts until you publish them. They pass the same checks and have no number a day. The panel's number is a ceiling for the daily run, not a target: the daily automation's message says how many it writes (4). Cloudflare Workers AI is used only to draw a cover when a story came without one. Its free plan stops at its daily limit and cannot run up a bill.

Actions, AI desk, Run workflow: mode **check** shows what would happen to the stories that arrived, **today** shows what the writers would find now. Neither saves anything.

## SEO

The **SEO** tab in the admin panel (editors and owners) checks each live story with plain rules, in `admin/public/seo.js`: complete in both languages, subject early in the headline, summary, headings, picture size, sources, tags, links to related stories, two stories on one subject. It picks at most three jobs. Nothing changes until a person presses a button: **Auto fix**, below, or **Update live story** after editing. The same check is in the editor, under **Google check**. It also looks at the public site the way Google does: robots.txt, both sitemaps and the page of each story.

Two things are put right with no one asked:

- **Related links.** The site builder adds a “Read also” line to a story that links to no other live story, when another is clearly on the same subject (`autoLink` in `admin/public/seo.js`). The saved story is not changed.
- **New AI stories.** `node desk/tool.mjs send` asks the writer once to mend a long or clickbait headline, a subject that Google would cut off, a thin summary or a missing Hindi tag, before the story is sent.

**Auto fix** (editors and owners) lists the stories that have a tip on a headline, summary or tags; you tick the ones you want. It rewrites those only, puts each update live as the person who pressed it, and shows what changed with an **Undo**. Listing them reads your own database and does not use Gemini. When one model’s free limit is used up or it is busy, the next one in `MODELS` is tried. Gemini writes; plain code in `admin/src/fix.js` refuses a line with a figure or an English name that the story does not have, a lost “not” or plan, or too many new words. That cannot catch every change of meaning, so read the list. It never touches the story text. It needs the owner’s own free key: in Google AI Studio create an API key, then add it in Cloudflare as a secret named `GEMINI_KEY`. On Google’s free plan, what is sent (published story text) may be used to improve Google’s products.

What stays with a person: anything that needs a new fact, a second source, a photo, or a choice between two stories.

**Topic pages** live at `/topic/<name>/` and `/en/topic/<name>/`. The subjects and the tags that lead to them are in `site/topics.json`. A page appears by itself once 3 live stories in that language belong to it, and goes when there are fewer. Stories, the front page and the sitemap link to it. **Add to favorites on Google** under each story is a plain link; `favorites` in `site/config.json` switches it off.

Google's own numbers are optional and free:

1. In Google Search Console add a property of the type **URL prefix** with `https://news.thekisanstore.in/`, and send it both sitemaps.
2. In Google Cloud make a project, switch on the **Google Search Console API** and the **Google Site Verification API**, and make a service account with no roles. Under Keys, add a key of the type JSON.
3. In Cloudflare add the whole JSON file as a secret named `GOOGLE_KEY`. Never put it in this repository, a chat or a mail.
4. In the panel, SEO, press **Connect**. The key gets a code from Google, the site shows the code on its front page after the next rebuild, and the second press tells Google to look.

Step 4 is there because Search Console refuses new service accounts as users ("email not found", a fault at Google since April 2026). It makes the key an owner of this one property, so guard it. Once the fault is gone, a user with the permission **Restricted** is enough.

The code on the front page must stay, or Google forgets the key. Codes to keep for good go into the list `google` in `site/config.json`.

The panel reads the numbers when somebody opens the tab, and stores nothing.

## Backups

The free database keeps none. In the panel, Safety, **Download a backup** each week and keep the file private. To restore into a new Supabase project: run the files in `supabase/migrations` in order, then `node tools/restore.mjs <backup file>` and follow what it prints. Published stories are also copied weekly to the `published-copy` branch.

## Lost access

- **A writer or editor:** an owner opens People, **Reset sign-in**, and sends the new invite.
- **The owner:** run step 5 again. It removes the old sign-in and prints a new code.

## Working on the code

```
npm ci
npm test                      # code tests
node site/build.mjs --feed samples/feed.json --media samples/media --out dist --samples
node tools/preview.mjs preview/index.html
```

`tests/security` attacks a local copy of the whole system. It refuses to run against anything but localhost. Read [SECURITY.md](SECURITY.md) before changing anything in `admin/` or `supabase/`.

Fonts: the reader’s own system fonts, plus Inter on wide screens (SIL Open Font License), as on The Kisan Store’s site. Covers use the fonts beside them in `site/static/fonts`. Weather: MET Norway, CC BY 4.0, fetched by the site builder. Sample photos keep the credits listed in `samples/feed.json`.
