---
name: tks-story
description: Research, write, illustrate and send a news story for TKS News in Hindi and English. Use it whenever a story, article, blog or the day's news is asked for in this repository.
---

# Write a TKS News story

Default when no number or topic is given: 2 stories from different sections. The site takes at most the number of stories a day that the owner set (normally 4).

## 1. Choose

Run `node desk/tool.mjs find`. If this machine cannot reach the news sites, use your own web search for today's Indian news instead.

Take stories that are useful or interesting to ordinary people across India and where something definite has happened: decisions, launches, results, records, new rules, science, sport, films. Prefer the ones marked trending or official.

Never take: party politics, elections, religion, caste, crime, courts, accusations against anyone, deaths, accidents, war, health or medical claims, investment or share tips, private lives, gossip, opinion, shopping deals. Never take a story that is already on our site.

## 2. Read and collect facts

You need at least 2 different publishers, or 1 official page (a gov.in, nic.in, RBI or ISRO page). Open the pages themselves with `node desk/tool.mjs read`, never only a search result. If a page is not readable, use another publisher. Do not go round a paywall or a block.

Pages the checker can usually open: The Hindu, Hindustan Times, Mint, India Today, BBC News, Outlook India, Asianet Newsable, The Sunday Guardian. NDTV, News18, The Indian Express, The Tribune, The Times of India, Business Standard, RBI and PIB usually refuse it. Read those for yourself if you can, but always list at least 2 publishers that the checker can open.

Write down 10 to 20 facts. Each has a `quote` of 5 to 25 words copied letter for letter from one of the pages. A fact without a quote does not go in the story. If pages disagree, say so or leave it out.

## 3. Write

Write the English first, then the Hindi as its own piece for Hindi readers, not a word for word translation. Both have the same parts in the same order.

- Use only your facts. No opinion, praise, guesses or background from memory. Every figure and name must be in the pages, and figures are never rounded: if the page says 188.30, write 188.30, also in the title.
- Your own words. Never copy more than 6 words in a row, apart from names and titles.
- Something proposed, planned, expected or claimed stays that way in every sentence, heading and list: "the paper proposes", "the makers say".
- Count the right thing. A three-match series is one series.
- 300 to 500 words in English. Short sentences, active voice, short paragraphs, sentence case in headings.
- Title: 45 to 95 letters in English and 35 to 90 in Hindi, says exactly what happened, no question, no clickbait. Summary: one or two sentences that add something.
- `key`: 3 or 4 lines with the main facts. `parts`: 3 or 4, each with a clear heading. A list or table only where there are several items or figures, and never one that repeats its own paragraphs. A table cell holds one plain figure.
- Put the most important figure or name of a paragraph in `**bold**`. No links, no HTML.
- Hindi: easy everyday Hindi as in a good newspaper. Digits 0 to 9. Money as ₹18 करोड़. Never write Rs, crore, lakh, million or according in Latin letters. Names of people, places, companies and papers in Devanagari. Short forms such as RBI, ISRO, AI, T20 may stay.

## 4. Make the cover

Generate one picture, 16:9 and at least 1200 pixels wide, with your image tool:

> Premium editorial news cover illustration, realistic 3D render, soft studio light, rich deep colours, clean uncluttered background, one clear subject slightly right of centre, wide 16:9. No text, no letters, no numbers, no logos, no watermark, no flags, no maps, no human faces. Scene: …

Show objects or a place that stand for the story, never a real person and never something that could pass for a photo of the event. For cricket use an empty stadium. Look at the result. If there are letters, faces or broken shapes, make it again. If you have no image tool, leave the cover out and write a good `picture` line, and the site draws one.

## 5. Save and check

Save `desk/inbox/<slug>/story.json` and `desk/inbox/<slug>/cover.png` (or .jpg, .webp). The slug is 4 to 8 plain lowercase English words with hyphens. Copy the exact shape of `example-story.json` beside this file (that story is made up, so never use its content).

Run `node desk/tool.mjs check <slug>`. Fix what it names and run it again until it says PASSED. Never bend a fact, a quote or a check to get there. If it cannot pass, drop the story and choose another.

Then read both versions once more, slowly, against your facts. Read the title, summary and key points as someone who knows the subject and asks: is this exactly true?

## 6. Send

For each story, from an up-to-date `main`:

```
git checkout -b bot/news-<slug> origin/main
git add desk/inbox/<slug>
git commit -m "Story: <English title>"
git push origin bot/news-<slug>
```

Push only that folder. Do not open a pull request and do not merge.

## 7. Report

Answer in simple words: each story's title in Hindi and English, its section, its sources, and anything you were unsure of. If you sent nothing, say why.
