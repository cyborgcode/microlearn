# Reed

Deepstash-style **idea cards from your own ebooks**, shown in an Upscroll-style
**full-screen swipe feed**. It's an installable, offline-first PWA, and your books never leave your device.

## Features

- **Bring your own books:** EPUB, PDF (with selectable text), TXT and Markdown. Import with the file picker, drag and drop, or by opening a file with the installed app.
- **Automatic idea extraction, all on device:** each chapter is scored with TF-IDF keyword weights plus heuristics. You get 💡 ideas (1–4 sentence passages with a headline), ❝ attributed quotes, and ☰ key-point lists. Front and back matter is skipped.
- **Cards that make sense on their own:** passages that tell a story (past-tense narration, dialogue, names) score down and general claims, definitions, causes and advice score up. The storytelling score of a passage with $s$ sentences is
  $$n = \frac{0.9\,\max(0,\; p - 0.6\,g)}{s} + 0.25\min\!\left(\tfrac{f}{s}, 2\right) + 0.15\min\!\left(\tfrac{c}{s}, 3\right) + 0.35\,[\text{dialogue}]$$
  where $p$ counts past-tense narration words, $g$ general-statement verbs, $f$ first-person words and $c$ mid-sentence capitalised names. Each card also carries:
  - **Context:** when a card starts mid-thought ("This is why…"), the sentence that set it up.
  - **→ Try this / 💡 Why it matters:** the nearby sentence (same paragraph or the next three) that gives advice or a reason, chosen by how many of the card's key concepts it shares.
  - **📖 In a nutshell:** a chapter with several cards opens with a summary card: its three most central claims in reading order, plus its key concepts as chips.
  
- **✨ Smarter cards with Gemini (optional):** paste your own Gemini API key in **Profile → Settings**. Gemini reads each chapter and gives every card a headline that states the insight, a one-sentence plain-language explanation, a takeaway, and a usefulness rating $u \in \{1,\dots,5\}$. Reed then ranks by $q = \frac{u-1}{4}$ instead of the extractor's score and leaves out cards rated $u = 1$. The book excerpt itself is never changed; it is shown under *From the book*. Chapter summaries get rewritten key points. It uses the newest **Flash** model your key can reach. Cards go in batches of 16, each with the paragraphs just before and after it, so a whole book takes a handful of requests; the reels Reed is about to show jump the queue in small, fast batches, so you never wait for them. Progress is saved after every batch and continues the next time the app is open; when Flash reports a rate or daily limit, the rest of the run switches to **Flash-Lite**, which allows more free requests. The key stays in this browser (not in backups) and chapter text goes only to `generativelanguage.googleapis.com`; without a key nothing leaves the device.
  Books added before this change are re-extracted once from their stored chapters. Ids stay the same, so likes, reviews and saves carry over.
- **Topics:** each idea is tagged locally as Mind, Learning, Productivity, Health, Science, History, Money or Relationships.
- **Illustrations:** every card gets a generated poster-style picture (hills, sea, peaks, planets, dunes, columns, forest), seeded by the idea so it never changes. They're made on the device; no image files or downloads.
- **Living pictures:** stars twinkle, clouds drift, the sun breathes and full-screen pictures slowly push in. Motion only runs while a picture is on screen, and it is off when your device asks for reduced motion.
- **Rare scenes and the Gallery:** about $1$ in $9$ pictures is a rare scene (aurora, comet, rainbow or nebula, lanterns). There's no label on the card: you just notice it. The first time you find one it quietly adds $+25$ XP. Collect all $7 \times 5 = 35$ scenes in **Profile → Gallery**.
- **Today:** one featured idea per day, your goal and streak, reviews due, picks for you, your books, and recently saved ideas.
- **Reader:** a full-screen page with the picture, a highlighted "Key idea" box, and the surrounding passage from the book, with an option to read the whole chapter.
- **Explore:** search across all ideas in all books, and browse by topic, quotes, key points or book.
- **Library:** books (with per-chapter idea lists, your own ideas, edit and delete) and **Stashes** (collections, exportable as Markdown).
- **Spaced review:** liked and saved ideas return as review cards: recall, reveal, then answer *Forgot* or *I remembered*. The interval grows as $I_{n} = I_{n-1}\cdot EF$ (ease factor $EF$ starts at 2.5, as in SM-2).
- **Stories:** a row of rings on Today ("For you" plus one per book). Tap one for full-screen stories with progress bars. Tap right for next and left for back, hold to pause, swipe sideways to change book, swipe down to close. Rings stay coloured until you've seen them today.
- **Reed:** an endless full-screen feed of chunks from your books, like Instagram Reels or TikTok, with the tab bar always there and nothing popping up while you read. Each reel has a bar along the top that fills over the time it takes to read. Double-tap to like. A *Fill the gap* quiz shows up every 7 reels. The **For you ▾** pill picks a topic, a book, a stash or due reviews.
- **It learns what you like:** every reel teaches the recommender. Staying to read counts for it, and so do likes, saves, shares and opening *Read*. A quick flick past counts against it. Each reaction gives a reward $r \in [-1, 1.5]$, and the reel's topic, book, chapter, kind and length move toward $r$ at rate $\max(0.15, \tfrac{1}{n+1})$. The next reel maximises
  $$0.55\,q + 1.2\,a + \text{novelty} + \text{review} + u\cdot\xi - \text{sameness},$$
  where $q$ is the chunk's extraction score, $a$ your affinity for its features, and $u\cdot\xi$ a random exploration bonus scaled by how little is known yet. The reel two ahead is re-picked after every swipe, so the feed adapts as you scroll. A reel picked mostly by your taste says why, for example "✦ Because you like Productivity".
- **Chapters as series:** chunks show *Part k of N*. Chapters start at part 1 where possible. If you stay on a reel, the next part of the chapter is lined up right after it (↪ *Part 2 of 4*, with a "Next: part 2 ↓" hint). When you've seen everything, the feed starts over, skipping what you just saw.
- **XP and levels (quiet):** tracked in the background with no pop-ups, and shown in Profile. Reading earns 10 XP, a full read 15, a review or right quiz answer 20, a save 5, and hitting your daily goal 50. Level $L$ needs $T(L)=25L(L+1)$ XP in total.
- **Combos:** reading ideas within 25 s of each other builds a multiplier up to $\times 3$, shown in the status chip.
- **Golden ideas:** about 1 in 12 ideas quietly gives double XP the first time you read it. It looks like any other card.
- **Badges and streak freezes:** 14 badges to unlock. Every 7-day streak earns a freeze (hold up to 2), which is used automatically if you miss a day.
- **Profile:** your level and XP bar, a **Learning Map** radar of ideas read per topic (Today / 7 days / 30 days / All), stats (ideas read, full reads, reviews), streak, and a 14-day chart, freezes and badges. Settings and data tools are behind the gear button.
- **Private and offline:** everything is stored in IndexedDB, and fonts are bundled. There's JSON backup and restore, and the app works with no connection after the first visit.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (extractor + feed ordering)
npm run build      # typecheck + production build in dist/
npm run preview    # serve the production build (service worker enabled)
```

## Deploy on Vercel

1. In Vercel, choose **Add New → Project** and import this GitHub repository.
2. Leave the settings as detected. `vercel.json` already sets the framework (Vite), `npm ci`, `npm run build` and the `dist` output folder.
3. Deploy. Every push to the production branch redeploys, and other branches get preview URLs.

`vercel.json` also sets:
- **Caching:** hashed `assets/` files are cached for a year. `sw.js`, `index.html` and the manifest are always revalidated, so installed apps pick up new versions (the service worker updates itself).
- **Security headers:** a strict Content-Security-Policy (the app only loads its own files and makes no outside requests), `nosniff`, `no-referrer` and a Permissions-Policy.

`npm run preview` serves the same security headers, so you can test them locally before deploying.

Routing uses `#/…` URLs, so no rewrite rules are needed. On a phone, open the Vercel URL and use **Add to Home Screen** (or the **Install app** button under **You**) to install it.

## Project layout

| Path | What it does |
|---|---|
| `src/parsers/` | EPUB (JSZip + DOMParser), PDF (pdf.js: headers/footers removed, paragraphs rebuilt, outline → chapters), TXT/MD |
| `src/extract.ts` | Idea extraction (pure functions, unit tested) |
| `src/feed.ts` | Review queue ordering, streaks (pure, unit tested) |
| `src/reco.ts` | Reed recommender: rewards, taste learning, ranking, chapter threads (pure, unit tested) |
| `src/db.ts` | IndexedDB storage, review scheduling, backup |
| `src/topics.ts`, `src/art.ts` | Topic tagging; generated illustrations, rare scenes (pure, unit tested) |
| `src/card.ts` | Idea card, mini card and full-screen reader |
| `src/rewards.ts`, `src/levels.ts` | XP, levels, combos, golden ideas, badges, streak freezes |
| `src/quiz.ts` | *Fill the gap* quiz builder (pure, unit tested) |
| `src/stories.ts`, `src/status.ts` | Story rings and viewer; streak/combo/level chip |
| `src/views/` | Today, Reed, Explore, Library/Book/Stashes, Profile |

## Limitations

- Scanned PDFs (images without a text layer) aren't supported, because there's no OCR.
- DRM-protected ebooks can't be read. Use DRM-free files.
- Extraction is heuristic, not AI. Use *Edit* or *Hide* on a card to curate, and "Ideas per chapter" in **You → Settings** to get more or fewer cards.
