---
name: tks-story
description: Pick today's big and viral news, have several stories for TKS News written at the same time in Hindi and English with covers, and send them. Use it whenever a story, article, blog or the day's news is asked for in this repository.
---

# TKS News, start to finish

Default: 4 stories. The site takes at most the number a day that the owner set (normally 4).

## 0. Daily run or the owner's own stories

- **The message starts with "Daily run"** (the owner's daily automation): these are the day's stories. Send them the normal way. They count toward the number a day set in the panel.
- **Any other request** (a number of stories, a topic, "write 6 stories", one link): these are the owner's own stories. They do not count toward the daily number and go out at once. Add ` --extra` after the brief in each helper's message (step 3).
- **The owner says to keep them, not publish yet, or publish later:** add ` --draft` instead. They wait in the panel's drafts for the owner.

For the owner's own stories, write as many as they asked for, not 4.

## 1. Find (one command)

```
node desk/tool.mjs today
```

In a few seconds it reads the headlines of the big publishers and Google Trends, leaves out what we already have, opens the pages of the strongest stories and saves a brief for each one in `desk/today/`. You need no other research, and you need not open the briefs.

- **Nothing viral in the list, or asked for a topic that is missing?** Do one web search, pick 2 links from different big publishers, and run `node desk/tool.mjs brief <url> <url>`.
- **It says it cannot reach the news sites?** Do one web search for today's big and viral headlines in India, and give each helper 2 links in place of a brief.

## 2. Choose

From the list, by headline only: different sections, useful or fun for ordinary people across India, something definite has happened. One of them viral, if there is a good one.

Never: party politics, elections, religion, caste, crime, courts, accusations, deaths, accidents, war, health claims, share tips, private lives, gossip, opinion.

## 3. Write, all at the same time

Start one helper (`self`) for each story, all in the same step, each with this message:

> Follow .agents/skills/tks-story/WRITE.md for desk/today/1.md

For the owner's own stories the message ends with ` --extra` (or ` --draft`), as step 0 says:

> Follow .agents/skills/tks-story/WRITE.md for desk/today/1.md --extra

Give a helper nothing else and add no helper for checking, editing or research. If helpers cannot be started here, write the stories yourself one after another with the same guide.

## 4. Report

When the helpers are back, one line for each story: its title and SENT, or why it was dropped. Do not open or re-read the stories.
