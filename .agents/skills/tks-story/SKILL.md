---
name: tks-story
description: Pick today's high-reach news from the 24 authentic sources, have several stories for TKS News written at the same time in Hindi and English with real credited photos (AI fallback only when none found), supervise writers, verify everything, and send them. Use it whenever a story, article, blog or the day's news is asked for in this repository.
---

# TKS News Orchestrator Runbook

Before starting, also read [WORKFLOW.md](WORKFLOW.md) for the full pipeline architecture, **24 authentic sources** table, **reach & traffic selection strategy**, real-photo-first credit rules, error recovery playbook, and anti-loop supervision rules.

Default: **4 stories** (daily ceiling set in the admin panel, normally 4).

## 0. Mode & target count

- **Message starts with "Daily run"** (scheduled daily automation): send the normal way (`bot/news-<slug>`, no `--extra` or `--draft`). Counts toward the daily limit.
- **Any other request** (topic, link, or extra batch like "write 5 stories"): owner's own stories. Add ` --extra` after the brief in each writer's message (publishes outside the daily limit).
- **Owner asks to keep as draft / publish later:** add ` --draft` instead.

**Official notices (daily run only):** half of the target, so **2 of 4**, comes from the `OFFICIAL NOTICES` list that `node desk/tool.mjs today` prints. Each rests on its one official page, which is enough. Take fewer only when the list is shorter or a brief is on the leave-out list, and fill the rest with news. Do not swap them out for higher-reach news, and do not add a second source to them. If this computer cannot reach the sites, find the releases with `google_search` on `pib.gov.in`, read each English release in full with `google:browse`, and save it as a brief.

## 1. Sync & discover (`target + 2` briefs)

1. If the working tree is clean on `main`, pull the latest rules/scripts: `git pull --ff-only`.
2. Run:
   ```bash
   node desk/tool.mjs today
   ```
   It pulls feeds strictly from the **24 approved authentic sources** (plus official RBI) and Google Trends India, skips stories already live OR pushed on `origin/bot/*`, filters out `CI_BLOCKED` hosts from primary pairs, scores clusters by **trends + reach + publisher consensus + freshness**, and writes up to 8,000 chars per source into `desk/today/`.
3. Ensure at least **`target + 2` usable briefs** exist after applying the leave-out list in step 2 (so backup stories are ready if a writer hits a blocker or duplicate).
   - Missing high-reach/viral story, missing requested topic, or fewer than `target + 2` eligible briefs? Do **one** `google_search`, pick **at least 2 full article URLs from different CI-readable authentic sources** (see `WORKFLOW.md` §3 — never rely solely on `CI_BLOCKED` hosts like Reuters, AP, WSJ, FT, Economist, Bloomberg, PTI, Times of India, or Dainik Bhaskar; never pass section homepages or `/videos/` URLs), and run `node desk/tool.mjs brief <url> <url>`.
   - If `tool.mjs` cannot reach news sites at all (restricted VM egress), use `google_search` + **`google:browse`** to fetch and read the **FULL article text** from at least 2 CI-readable authentic sources (or 1 official page) per story, save them into `desk/today/<n>.md` using the exact brief format (`section:`, `sources:`, optional `official_sources:`, full body text), and pass that brief to each writer. Never write from 2-line search snippets!

## 2. Choose `target` high-reach stories + `2` backups

Prioritize stories built to maximize website reach & Google Discover / Search CTR (see `WORKFLOW.md` §3B):
- Look for `trending` and `high-reach` tags printed by `node desk/tool.mjs today`.
- Pick from distinct sections (`india`, `business`, `technology`, `sports`, `entertainment`, `viral`), prioritizing everyday utility (RBI/UPI/EPFO/gold/railways/weather/farming), major AI/tech launches, cricket/sports milestones, blockbuster entertainment, and big global stories affecting India/readers. Include at least 1 viral or trending story when eligible.
- Confirm none duplicate `news.thekisanstore.in/en/search.json` or recent `origin/bot/*` branches.

**Strictly leave out:** party politics, elections, religion, caste, crime, legal courts, accusations, deaths, accidents, war, unverified health claims, share tips, private lives, gossip, opinion.

## 3. Dispatch parallel writers

Start one `self` subagent (`Model: "inherit"`, `Workspace: "inherit"`) per chosen story in a single `invoke_subagent` call. Give each writer only:

> Follow `.agents/skills/tks-story/WRITE.md` for `desk/today/<n>.md` [add `--extra` or `--draft` if required]. Use only the approved authentic sources in the brief (full article text read — never snippets). Prefer an original/real licensed or official photo with credits (up to 3 targeted searches via `node desk/tool.mjs photo` + `fetch-photo` + `view_file`); use `generate_image` AI fallback ONLY after 3 real-photo searches return no matching clean photo. Never send without a cover, never recycle `desk/covers/`, and never create a blank/gradient image. Cap retries at 2 per step and reply `BLOCKED | <slug or brief> | <exact error>` immediately if stuck.

If subagents cannot be started, write the stories sequentially following `WRITE.md`.

Track each writer's `conversationId`, `brief`, `slug`, `status`, and `redirectCount` (max `1`).

## 4. Supervise, recover errors & break loops

As writers reply:
- Accept `SENT` lines temporarily (you will verify them all in step 5).
- If any writer reports `BLOCKED`, fails validation, uses a bad/blank/recycled cover, hits a `CI_BLOCKED`/403/non-article source, hits a duplicate, or appears stuck:
  1. Diagnose the exact failure using `WORKFLOW.md` §4 (Error Recovery Playbook).
  2. Send **one** concrete corrective directive via `send_message` to that writer (exact alternate CI-readable authentic source URL, better photo search query, explicit authorization to use `generate_image` fallback after 3 failed searches, or switch to backup brief `desk/today/<k>.md`).
  3. **Hard anti-loop cap:** max **1 redirection per writer**. If still stuck/looping after 1 redirection (check `manage_subagents` `list` only if unresponsive), kill/stop waiting on it and assign a backup brief to a fresh writer (or finish that story directly).

## 5. Mandatory final verification gate

Before writing your final response, run:

```bash
node desk/tool.mjs verify <slug1> <slug2> ...
```

Every `SENT` story must print `OK <slug> | bot/... | <provenance>` confirming:
- `story.json` is valid, cites only approved authentic sources with >= 2 CI-readable publishers (or 1 official page), no section homepages or `/videos/` URLs, and has complete `picture_rights` + `picture_credit` (+ `picture_source_url` for real photos).
- Cover exists locally AND on the pushed remote branch, passes dimension checks (`>= 1000x560`), is NOT blank/gradient, is NOT recycled from `desk/covers/`, and is NOT duplicated across the batch.
- No duplicate slugs or titles in the batch.

If any story prints `FAIL`, fix or swap it with a backup brief and re-run `verify` until every claimed `SENT` story is `OK`.

## 6. Report

Output one line per story:
- `<English title> — SENT | <branch> | cover: REAL (<credit>)` or `cover: AI fallback`
- `<brief or topic> — DROPPED | <short reason>`
