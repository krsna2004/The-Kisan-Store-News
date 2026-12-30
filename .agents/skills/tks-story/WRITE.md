# Write one story

You get one brief (or 2 links). Read it once. It is all you need: do no other research. Then do these three things and stop.

## 1. Cover

Ask your image tool for one picture first, 16:9 and at least 1200 pixels wide, so that it is made while you write. Save it as `desk/inbox/<slug>/cover.png` (or .jpg, .webp). Make it again only if it shows letters or a face. No image tool? Leave it out.

> Premium editorial news cover illustration, realistic 3D render, soft studio light, rich deep colours, clean uncluttered background, one clear subject slightly right of centre, wide 16:9. No text, no letters, no numbers, no logos, no flags, no maps, no human faces. Scene: …

The scene is objects or a place that stand for the story, never a real person. For cricket, an empty stadium.

## 2. Story

Save `desk/inbox/<slug>/story.json` in one go. The slug is 4 to 8 plain lowercase English words with hyphens.

```
{"section":"india | business | technology | sports | entertainment | viral",
 "sources":["the addresses from the brief"],
 "tags":["4 to 7: the main names, the subject in one word such as Cricket or AI, and at least one of them again in Hindi"],
 "picture":"one English sentence that says what the cover shows", "picture_hi":"the same in Hindi",
 "en":{"title":"","summary":"","key":["3 or 4 lines"],"intro":"",
       "parts":[{"heading":"","text":["one or two short paragraphs"],"list":["**Name**: detail"]},
                {"heading":"","text":[""],"table":{"head":["",""],"rows":[["",""]]}}],
       "next":{"heading":"","text":""}},
 "hi":{ the same shape, with the same number of parts }}
```

`list`, `table` and `next` are optional: a list or table only for several items or figures, and it never repeats its paragraphs. A table cell holds one plain figure. 3 parts are enough.

- **Only what the brief says.** Every name and figure comes from it, copied exactly and never rounded. Nothing from memory, no opinion, no guess. If the pages disagree, leave it out or name who says what.
- **Title:** says exactly what happened, no question, no clickbait, 45 to 90 letters in English and 35 to 90 in Hindi. The main name comes in the first 60 letters, because Google cuts the rest. A figure in it must be in two of the sources.
- **Plans and claims stay plans and claims** in the title too: "proposes", "plans to", "the makers say".
- **Your own words.** Never more than 6 words in a row from a source, apart from names.
- **English:** 250 to 400 words, short sentences, active voice, headings in sentence case. The key figure or name of a paragraph in `**bold**`. No links, no HTML.
- **Hindi:** its own easy, everyday newspaper Hindi, not a word for word translation. Digits 0 to 9, money as ₹18 करोड़, names in Devanagari. RBI, ISRO, AI, T20 may stay. Never Rs, crore, lakh, million in Latin letters.

## 3. Send

```
node desk/tool.mjs send <slug>
```

If your message ends with `--extra` or `--draft`, add the same word at the end: `node desk/tool.mjs send <slug> --extra`.

It compares the story with its sources in a few seconds and sends it. If it names a problem, mend only that and send once more. If it still says no, drop the story. Points about Google (title, summary, tags) never drop a story: they are asked once, and the next send goes. Do not re-read or polish a story that was sent.

Answer with one line: the English title and SENT, or why not.
