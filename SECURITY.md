# Security

This repository is public. Nothing secret belongs in it, and the design assumes attackers have read every line.

## How it is protected

- **Readers never touch the database.** The public site is plain files with a strict content policy and two small scripts, for the moving parts and for search. Weather is fetched by the site builder. The one thing a reader’s browser sends is a nameless count to our own backend.
- **Two steps to sign in.** A password of 12 or more characters, checked against known leaks, and a code from an authenticator app. The database itself refuses anyone without the second step.
- **No sign-up.** A trigger on the accounts table rejects every new account without an unused invite for that exact email. This does not depend on a dashboard setting.
- **Permissions live in the database.** No web role can read or write any table. The only way in is a short list of functions, and each one checks the session, the second step, the staff record and the role.
- **Sessions.** The browser holds a random number in an HttpOnly, Secure, SameSite=Strict cookie. Database keys stay on the server. Sessions end after an hour unused or 12 hours in all, and at once when someone is switched off.
- **Guessing.** 5 wrong tries for one email on one network, 20 for one network, or 30 for one email from everywhere cause a wait. Five wrong codes end the sign-in, and each code works once. A browser that has signed in before has its own count, so strangers cannot lock the owner out.
- **Dangerous steps** (staff, site details, backups) need a code typed in the last 10 minutes.
- **Story text is never HTML.** It is parsed into a fixed set of blocks and escaped. Pictures must be plain JPEGs, are redrawn on the phone to drop location data, and are checked again on upload and at build.
- **Records.** Every admin action is logged. The log can only be added to, and each entry is chained to the one before, so a change shows.
- **The site builder** proves itself with a pass that GitHub signs for each run, so there is no shared password. Outside actions are pinned to exact versions.

### The AI desk

- The owner's switch makes a random key, after a fresh second-step code. The database keeps only its hash and the admin backend keeps the key. Switching off destroys it at once.
- Only `newsdesk.yml` on the main branch of this repository can reach the desk's part of the backend. GitHub signs a pass for each run and the backend checks it.
- With the key, the desk can add its own stories and pictures: the daily number set in the panel (at most 6), plus any number of stories the owner asked for by hand. Those have no ceiling, on the owner's word, so a runaway Antigravity loop is stopped only by the AI desk switch and the free storage limit; every story still passes the checks. It cannot read or change other people's drafts, staff, settings or live stories.
- Stories from Google Antigravity arrive on `bot/news-*` branches (`bot/extra-*` and `bot/draft-*` for the owner's own) of this repository, so only an account that can push here can send one. The branch is read as plain data with size limits and is never checked out or run. Antigravity holds no key to the newsroom, the database or the panel.
- Web pages it reads are treated as material. Nothing from them reaches the site except as escaped text, and links come from the code, not from a model.

### Readers: For you and the counter

- What a reader reads or chooses stays in their browser (`site/rank.js`). No account, ID or cookie. For you is on by default and keeps reading history on the device until it is switched off in Settings. India’s data protection rules (in force from about May 2027) may treat that as needing consent, and bar behaviour tracking of under-18s: review before then.
- `POST /count` is open to anyone, so it can only add 1 to a few fixed totals (`admin/src/hit.js`). It stores no name, ID or address. Cloudflare’s per-request log, which would hold the address, is off for the whole backend (`observability.logs.invocation_logs`).
- Someone determined can inflate the counts, and a flood uses up the same daily allowance as the panel. Treat the numbers as estimates. `"count": false` in `site/config.json` switches counting off.

### The SEO tab

- It reads our own public pages and, with the optional `GOOGLE_KEY`, our own Search Console numbers. Its part of the backend takes no address from outside, only a story's plain name, and serves only editors and owners.
- The Google key belongs to an account that owns one property in Search Console, this site, and nothing else. The code asks Google for view-only passes, apart from the owner's **Connect** button. The key stays in Cloudflare and is never sent to the panel or written to a log. Whoever stole it could change this site's Search Console settings: delete the key in Google Cloud and take its code off the front page.
- Search words come from strangers, so the panel shows them as plain text like everything else.

- **Auto fix** works only for a signed-in editor or owner, with that person’s own database rights. It sends a published story to the Gemini API with the `GEMINI_KEY` secret, which stays in Cloudflare. Gemini’s answer is treated as untrusted text: only a headline, a summary or tags that pass the checks in `admin/src/fix.js` are saved, never the story text.

## What this cannot protect against

- **A mistake in a story that plain comparison cannot see**, such as a sentence that turns a fact around without changing a name or figure. No second AI reads the stories any more. Look over what goes out, take a wrong story down, and publish a correction.

- **Someone who gets into the owner’s GitHub, Cloudflare, Supabase, domain or email account.** Any one of them can change or take down the site. Turn on two-step verification on all five.
- **A phone with malware**, or an owner who types a code into a fake page. Always open the panel from your own bookmark.
- **Floods.** GitHub shields the public site, but someone can use up the panel’s free daily allowance (100,000 requests). The panel then stops until the next day, 5:30 AM India time. The public site stays up.
- **Free-plan limits.** The database has no automatic backups, and pauses after about a week without use. The regular checks from GitHub should prevent that, but GitHub switches those off after 60 days without activity in this repository.
- **A block by an internet provider.** Some Indian providers blocked supabase.co from 24 February to 3 March 2026. Staff browsers do not contact it directly, so the panel should keep working through that.

## Reporting a problem

Use this repository’s Security tab, **Report a vulnerability**. Please do not open a public issue.
