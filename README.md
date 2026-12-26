# TKS News

A Hindi and English news site at news.thekisanstore.in, with its own newsroom. It is separate from The Kisan Store’s shop site.

| Part | Where it runs | What it does |
| --- | --- | --- |
| Public site | GitHub Pages | Plain files built from published stories. No login, no database, no cookies. |
| Newsroom backend and admin panel | A Cloudflare Worker, `kisan-store-news-admin` | Sign-in, writing, review, scheduling, publishing, pictures, staff, backups. |
| Database, accounts, pictures | A Supabase project of its own, `kisan store news` | Holds everything and enforces who may do what. |

The front page has moving top stories, a numbered trending list, a feed that puts a reader’s own topics first, and weather for 32 cities. Editors choose the top and trending stories in the panel under **Front page**. Left empty, breaking and newest stories fill those places.

A story goes: draft, review, then published or scheduled. Every 15 minutes GitHub asks the newsroom whether anything changed and rebuilds the site if so. GitHub can run that late, so allow about half an hour.

## Going live, once

1. **GitHub, Settings, Pages:** set Source to **GitHub Actions**. Keep the custom domain and tick Enforce HTTPS.
2. **Supabase, project `kisan store news`, Authentication, Sign In / Providers:** turn off **Confirm email** and save. Sign-up stays closed: the database refuses every new account without an invite.
3. **Cloudflare, Workers & Pages, Create:** import this repository, keep the name `kisan-store-news-admin`, leave the build command empty and deploy. Then add two secrets under Settings, Variables and Secrets: `SUPABASE_URL` and `SUPABASE_KEY` (the publishable key, never the secret one).
4. Put the Worker’s address in `site/config.json`.
5. In the Supabase SQL editor run `select news.owner_setup('you@example.com', 'Your Name');`. Open `https://<worker address>/#join=<the code it prints>` within 48 hours, choose a password and set up the authenticator app.

Optional: a `GITHUB_TOKEN` secret in Cloudflare makes publishing reach the site in minutes. Use a fine-grained token for this repository only, with **Actions: read and write** and nothing else.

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

Font: Anek Devanagari, SIL Open Font License. Weather: MET Norway, CC BY 4.0, fetched by the site builder. Sample photos keep the credits listed in `samples/feed.json`.
