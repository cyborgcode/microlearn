# Microlearn

Deepstash-style **idea cards from your own ebooks**, shown in an Upscroll-style
**full-screen swipe feed**. It's an installable, offline-first PWA, and your books never leave your device.

## Features

- **Bring your own books:** EPUB, PDF (with selectable text), TXT and Markdown. Import with the file picker, drag and drop, or by opening a file with the installed app.
- **Automatic idea extraction, all on device:** each chapter is scored with TF-IDF keyword weights plus heuristics (advice and insight signals, definitions, self-contained passages; dangling openers, dialogue and citations score lower). You get:
  - 💡 **Ideas:** 1–4 sentence passages with an automatic headline
  - ❝ **Quotes:** attributed quotes and epigraphs
  - ☰ **Key points:** bulleted lists
  - Front and back matter (copyright, contents, index, notes…) is skipped.
- **Swipe feed:** vertical snap scrolling, a filter chip per book, and books interleaved so you don't get the same book twice in a row. Double-tap to like. Like, save, share and "more" actions sit on the right.
- **Read in context:** tap the source bar to see the passage in its chapter, or read the whole chapter.
- **Stashes:** save ideas into collections, swipe through a stash, or export it as Markdown.
- **Spaced review:** liked and saved ideas come back as 🔁 review cards. Recall the idea, reveal it, then answer *Forgot* or *I remembered*. The interval grows as $I_{n} = I_{n-1}\cdot EF$ (ease factor $EF$ starts at 2.5, as in SM-2).
- **Habit tracking:** daily goal, streak, and a 14-day activity chart.
- **Your own ideas:** write ideas on any book, edit extracted ones, or hide ones that aren't useful.
- **Data:** everything is stored in IndexedDB. There's a JSON backup and restore (stashes, likes, review schedule, settings) and a "Protect storage" button that requests persistent storage.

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
| `src/views/` | Feed, Library/Book, Stashes, You |

## Limitations

- Scanned PDFs (images without a text layer) aren't supported, because there's no OCR.
- DRM-protected ebooks can't be read. Use DRM-free files.
- Extraction is heuristic, not AI. Use *Edit* or *Hide* on a card to curate, and "Ideas per chapter" in **You → Settings** to get more or fewer cards.
