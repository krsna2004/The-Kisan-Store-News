---
name: tks-story
description: Pick today's big and viral news, have several stories for TKS News written at the same time in Hindi and English with real credited photos (AI fallback only when none found), supervise writers, verify everything, and send them. Use it whenever a story, article, blog or the day's news is asked for in this repository.
---

# TKS News Orchestrator Runbook

Before starting, also read [WORKFLOW.md](WORKFLOW.md) for the full pipeline architecture, real-photo-first credit rules, reliable publisher list, error recovery playbook, and anti-loop supervision rules.

Default: **4 stories** (daily ceiling set in the admin panel, normally 4).

## 0. Mode & target count

- **Message starts with "Daily run"** (scheduled daily automation): send the normal way (`bot/news-<slug>`, no `--extra` or `--draft`). Counts toward the daily limit.
- **Any other request** (topic, link, or extra batch like "write 5 stories"): owner's own stories. Add ` --extra` after the brief in each writer's message (publishes outside the daily limit).
- **Owner asks to keep as draft / publish later:** add ` --draft` instead.

## 1. Sync & discover (`target + 2` briefs)

1. If the working tree is clean on `main`, pull the latest rules/scripts: `git pull --ff-only`.
2. Run:
   ```bash
   node desk/tool.mjs today
   ```
   It reads major publishers and Google Trends, skips stories already on `news.thekisanstore.in`, skips `CI_BLOCKED` WAF-403 hosts, and writes briefs to `desk/today/`.
3. Ensure at least **`target + 2` usable briefs** exist after applying the leave-out list in step 2 (so backup stories are ready if a writer hits a blocker or duplicate).
   - Missing viral story, missing requested topic, or fewer than `target + 2` eligible briefs? Do **one** web search, pick **2 links from different reliable publishers** (see `WORKFLOW.md` §3 — avoid `timesofindia.indiatimes.com`, `indianexpress.com`, `business-standard.com`), and run `node desk/tool.mjs brief <url> <url>`.
   - If `tool.mjs` cannot reach news sites at all, do **one** web search for today's India headlines from reliable publishers and pass 2 links per story directly to each writer.

## 2. Choose `target` stories + `2` backups

Pick from distinct sections (`india`, `business`, `technology`, `sports`, `entertainment`, `viral`), useful or fun for ordinary people across India, about something definite that has happened (include one viral story if a good one exists). Confirm none duplicate the live feed.

**Strictly leave out:** party politics, elections, religion, caste, crime, courts, accusations, deaths, accidents, war, health claims, share tips, private lives, gossip, opinion.

## 3. Dispatch parallel writers

Start one `self` subagent (`Model: "inherit"`, `Workspace: "inherit"`) per chosen story in a single `invoke_subagent` call. Give each writer only:

> Follow `.agents/skills/tks-story/WRITE.md` for `desk/today/<n>.md` [add `--extra` or `--draft` if required]. Prefer a real licensed photo with credits (`node desk/tool.mjs photo` + `fetch-photo` + `view_file`); use `generate_image` AI fallback ONLY after 2 real-photo searches return no matching clean photo. Never send without a cover or with a blank/gradient image. Cap retries at 2 per step and reply `BLOCKED | <slug or brief> | <exact error>` immediately if stuck.

If subagents cannot be started, write the stories sequentially following `WRITE.md`.

Track each writer's `conversationId`, `brief`, `slug`, `status`, and `redirectCount` (max `1`).

## 4. Supervise, recover errors & break loops

As writers reply:
- Accept `SENT` lines temporarily (you will verify them all in step 5).
- If any writer reports `BLOCKED`, fails validation, uses a bad/blank cover, hits a 403 source, hits a duplicate, or appears stuck:
  1. Diagnose the exact failure using `WORKFLOW.md` §4 (Error Recovery Playbook).
  2. Send **one** concrete corrective directive via `send_message` to that writer (exact alternate source URL, better photo search query, explicit authorization to use `generate_image` fallback after failed searches, or switch to backup brief `desk/today/<k>.md`).
  3. **Hard anti-loop cap:** max **1 redirection per writer**. If still stuck/looping after 1 redirection (check `manage_subagents` `list` only if unresponsive), kill/stop waiting on it and assign a backup brief to a fresh writer (or finish that story directly).

## 5. Mandatory final verification gate

Before writing your final response, run:

```bash
node desk/tool.mjs verify <slug1> <slug2> ...
```

Every `SENT` story must print `OK <slug> | bot/... | <provenance>` confirming:
- `story.json` is valid and has complete `picture_rights` + `picture_credit` (+ `picture_source_url` for real photos).
- Cover exists locally AND on the pushed remote branch, passes dimension checks (`>= 1000x560`), and is NOT blank/gradient.
- No duplicate slugs or titles in the batch.

If any story prints `FAIL`, fix or swap it with a backup brief and re-run `verify` until every claimed `SENT` story is `OK`.

## 6. Report

Output one line per story:
- `<English title> — SENT | <branch> | cover: REAL (<credit>)` or `cover: AI fallback`
- `<brief or topic> — DROPPED | <short reason>`
