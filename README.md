# Deceng Media

A private media studio that runs in the browser: compress a video to a size limit, trim, transcribe, clean up sound, record the screen, make a pas foto, and convert photos in bulk. **No file is ever uploaded.** Sister app of [Deceng PDF](https://deceng-pdf.vercel.app).

> **Status: phase 1 of 4.** The studio opens video, sound and photos, draws their frames and waveforms, and plays them on a timeline. The seven tools arrive in phases 2 to 4, and their pages say so.

| Tool | Phase |
|---|---|
| Compress video, Trim, merge & speed, Extract & clean audio | 2 |
| Transcribe, Record screen & voice | 3 |
| Background & pas foto, Batch images | 4 |

## How the privacy promise is kept

```mermaid
flowchart LR
  subgraph device[Your device]
    A[Video, sound, photos] --> B[Memory of the tab]
    B --> C[Timeline: frames, waveform, playback]
    S[Service worker<br/>app files only] -.-> B
  end
  B -. blocked by CSP and upload guard .-x E[Any server]
  F[Optional account] -->|transcripts you save, counts| G[(Supabase<br/>row-level security)]
```

1. **The browser enforces it.** The `connect-src` rule in [`next.config.ts`](next.config.ts) allows connections to this site and to the account database, and nowhere else. The site has no endpoint that takes a file.
2. **The page refuses to send files.** Every request passes through [`src/lib/upload-guard.ts`](src/lib/upload-guard.ts), which stops binary data, forms with files, and media written out as text. The panel behind the green badge shows its counters.
3. **The database has no place for them.** A saved transcript may hold words and moments only. A check in the database refuses anything else.

## What works today

- Drop or choose MP4, MOV, WebM, MP3, M4A, WAV, OGG, FLAC, JPG, PNG, WebP and AVIF files. They are recognized by content, not by name. MKV, AVI and HEVC stay in the tray where the browser can't play them.
- Frames and a waveform for each clip, length, picture size and data rate, all read on the device. Recordings above 40 minutes or 300 MB go without a waveform, because decoding them would take too much memory.
- One playhead over all clips: drag it, use the arrow keys, or press play.
- A check of what this browser brings: threads, SIMD, WebGPU, screen recording.
- Search with `Ctrl K` or `⌘ K` in English or Indonesian (`kompres`, `transkrip`).
- Dark and daylight themes, a layout for one hand on a phone, installable, and every page opens without a connection.
- Guest mode by default. Accounts are shared with Deceng PDF. A guest never contacts the account server, except to load the sign-in form.

## Cross-origin isolation

Video work on more than one core needs shared memory, which browsers allow only with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`. Safari does not know `credentialless`, so there the coming video tools run on one thread.

## Run it

You need Node.js 22 or later.

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # unit tests, and the migrations with their policies on an embedded Postgres
npm run lint && npm run typecheck
npm run build && npm start   # the service worker exists only in this build
```

### Connect accounts (optional)

1. Run the files in [`supabase/migrations`](supabase/migrations) in order. They create a schema of their own, `deceng_media`, so the project can be shared with other apps.
2. Set the variables below and rebuild.
3. In Supabase, under Authentication, URL Configuration, add `https://your-site/auth/callback` to the redirect URLs.

| Variable | Needed | What for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | for accounts | Address of the project. Public by design |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | for accounts | Publishable key. Public by design, row-level security does the work |
| `GEMINI_API_KEY` | from phase 3, optional | Summaries of transcripts. Not used yet |

## Install it on a phone

- **Android:** open the site in Chrome, then menu, Install app.
- **iPhone and iPad:** open the site in Safari, then Share, Add to Home Screen.

## Stack

Next.js 15 (App Router, all pages static), React 19, TypeScript in strict mode, Tailwind CSS 4, Radix UI in the shadcn/ui style, Framer Motion, Zustand, Supabase, Vitest with PGlite.

## Author

Designed and built by **Andi Bachdar Dachlan Daimina**: [portfolio](https://andi-bachdar-dd.vercel.app), [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380), [GitHub](https://github.com/ANDI-BACHDAR-DD). Built with the assistance of Claude (Anthropic).
