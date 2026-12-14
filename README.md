# Microlearn

Deepstash-style **idea cards from your own ebooks**, shown in an Upscroll-style
**full-screen swipe feed**. It's an installable, offline-first PWA, and your books never leave your device.

## Features

- **Bring your own books:** EPUB, PDF (with selectable text), TXT and Markdown. Import with the file picker, drag and drop, or by opening a file with the installed app.
- **Automatic idea extraction, all on device:** each chapter is scored with TF-IDF keyword weights plus heuristics. You get 💡 ideas (1–4 sentence passages with a headline), ❝ attributed quotes, and ☰ key-point lists. Front and back matter is skipped.
- **Topics:** each idea is tagged locally as Mind, Learning, Productivity, Health, Science, History, Money or Relationships.
- **Illustrations:** every card gets a generated poster-style picture (hills, sea, peaks, planets, dunes, columns, forest), seeded by the idea so it never changes. They're made on the device; no image files or downloads.
- **Today:** one featured idea per day, your goal and streak, reviews due, picks for you, your books, and recently saved ideas.
- **Feed:** a scrolling list of cards. A filter button lets you pick by topic, book, stash or ideas due for review. Double-tap a picture to like it.
- **Reader:** a full-screen page with the picture, a highlighted "Key idea" box, and the surrounding passage from the book, with an option to read the whole chapter.
- **Explore:** search across all ideas in all books, and browse by topic, quotes, key points or book.
- **Library:** books (with per-chapter idea lists, your own ideas, edit and delete) and **Stashes** (collections, exportable as Markdown).
- **Spaced review:** liked and saved ideas return as review cards: recall, reveal, then answer *Forgot* or *I remembered*. The interval grows as $I_{n} = I_{n-1}\cdot EF$ (ease factor $EF$ starts at 2.5, as in SM-2).
- **Profile:** a **Learning Map** radar of ideas read per topic (Today / 7 days / 30 days / All), stats (ideas read, full reads, reviews), streak, and a 14-day chart. Settings and data tools are behind the gear button.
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
| `src/feed.ts` | Feed ordering, review mixing, streaks (pure, unit tested) |
| `src/db.ts` | IndexedDB storage, review scheduling, backup |
| `src/topics.ts`, `src/art.ts` | Topic tagging and generated illustrations |
| `src/card.ts` | Idea card, mini card and full-screen reader |
| `src/views/` | Today, Feed, Explore, Library/Book/Stashes, Profile |

## Limitations

- Scanned PDFs (images without a text layer) aren't supported, because there's no OCR.
- DRM-protected ebooks can't be read. Use DRM-free files.
- Extraction is heuristic, not AI. Use *Edit* or *Hide* on a card to curate, and "Ideas per chapter" in **You → Settings** to get more or fewer cards.
