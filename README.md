# Deceng Media

A private media studio that runs in the browser: compress a video to a size limit, trim, transcribe, clean up sound, record the screen, make a pas foto, and convert photos in bulk. **No file is ever uploaded.** Sister app of [Deceng PDF](https://deceng-pdf.vercel.app).

> **Status: phase 3 of 4.** The five tools for video and sound work. The two for photos arrive in phase 4, and their pages say so.

| Tool | What it does | Phase |
|---|---|---|
| Compress video | Fits a video under 16 MB for WhatsApp, 25 MB for email, 10 MB for a course portal, or a limit of your own, and compares before and after side by side | 2, ready |
| Trim, merge & speed | Cuts on a timeline with two handles, joins clips of different shapes, plays at 0.75× to 2×, saves as video, MP3 or GIF | 2, ready |
| Extract & clean audio | MP3 at 192 kbps or WAV from any video or recording, with a filter that makes voices clear | 2, ready |
| Transcribe | Whisper writes down speech in Indonesian or English on the device. Click a sentence to hear it, correct it, save it as TXT, SRT or VTT, and ask for key points if you like | 3, ready |
| Record screen & voice | Screen, sound of the computer and microphone in one file, with live levels, pause, and one click to trim, compress or transcribe | 3, ready |
| Background & pas foto, Batch images | | 4 |

## How the privacy promise is kept

```mermaid
flowchart LR
  subgraph device[Your device]
    A[Video, sound, photos] --> B[Memory of the tab]
    B --> C[Timeline: frames, waveform, playback]
    B --> W[FFmpeg in a web worker] --> R[Finished file, saved from the tab]
    B --> H[Whisper in a web worker] --> T[Transcript]
    S[Service worker<br/>app files only] -.-> B
  end
  B -. blocked by CSP and upload guard .-x E[Any server]
  T -. only the words, only on a click .-> Q[/api/summary/] --> M[Google Gemini]
  F[Optional account] -->|transcripts you save, counts| G[(Supabase<br/>row-level security)]
```

1. **The browser enforces it.** The `connect-src` rule in [`next.config.ts`](next.config.ts) allows connections to this site and to the account database, and nowhere else. The site has one endpoint, `/api/summary`. It takes the words of a transcript and refuses files.
2. **The page refuses to send files.** Every request passes through [`src/lib/upload-guard.ts`](src/lib/upload-guard.ts), which stops binary data, forms with files, and media written out as text. The panel behind the green badge shows its counters.
3. **The database has no place for them.** A saved transcript may hold words and moments only. A check in the database refuses anything else.

## The video engine

FFmpeg runs as WebAssembly in a worker of its own ([`src/lib/ffmpeg/engine.ts`](src/lib/ffmpeg/engine.ts)). It comes from this site and not from a CDN: about 10 MB over the network the first time a tool runs, with its progress shown. After that it stays in the browser's cache and works offline.

- **Files are mounted, not copied.** A video of 500 MB takes no memory by itself. The finished file does.
- **Several cores where possible.** If a browser promises shared memory and then fails, or the engine stays silent for 40 seconds, the job starts again on one core by itself.
- **Cancel ends the engine at once** and frees its memory. Jobs wait for each other.
- **Commands are plain lists** in [`commands.ts`](src/lib/ffmpeg/commands.ts). The tests run the very same commands on the very same engine and measure what comes out.

### How a size limit becomes a bitrate

```
video kbps = max(150, limit × 0.95 × 8 / seconds − sound − container)
```

1 MB counts as 1,000,000 bytes, so a result fits whichever way a service counts. The resolution steps down through 1080p, 720p, 540p, 480p and 360p until there are enough bits for each pixel. If the first result is still above the limit, it is encoded once more with the difference worked in. If even the smallest picture would be unwatchable, the tool says so and offers the smallest limit that works, or a shorter part.

### What "clear voices" does

`highpass=f=85` twice removes the rumble below any voice, `afftdn` learns the steady noise and subtracts it, and `loudnorm` brings quiet and loud speakers to −16 LUFS. You can hear twelve seconds before you run a whole recording.

### Good to know

- Speed depends on the device. On a computer with two cores, 20 seconds of 1080p took 26 seconds to compress. An instant cut of 150 seconds out of a file of 560 MB took 14.
- An instant cut copies the video as it is, so its start can move back to the nearest full picture. A normal cut is exact and encodes again.
- Everything the tools save leaves out the metadata of the source, including the place where a phone recorded it.

## The speech model

[Whisper](https://github.com/openai/whisper) `base` and `tiny` run through Transformers.js 4 and ONNX Runtime in a worker ([`src/lib/speech`](src/lib/speech)).

- **The site serves the models itself.** `scripts/fetch-models.mjs` downloads them from Hugging Face during the build, at a fixed revision, and compares the SHA-256 of every file. A visitor's browser never contacts a model hub. The first transcript fetches 58 to 95 MB, depending on the model, and everything stays in the browser's cache.
- **Recordings of any length.** FFmpeg turns the sound into 16 kHz pieces, 115 MB for an hour, that the browser can keep on disk. The model hears half a minute at a time, and each window begins where the last sure sentence ended.
- **Fewer inventions.** Whisper makes up words over silence and sometimes gets stuck in a loop. Silent parts are skipped, windows end at long rests, loops are heard again with other settings, and words over a silent stretch are dropped.
- **Graphics chip or processor.** With WebGPU and 16-bit shaders the chip does the work, after it has transcribed a known sentence correctly and fast enough. If it fails there or later, the processor goes on from the same place.
- **Accuracy is limited.** `base` understands clear Indonesian well and makes mistakes with names, dialects and several people at once. `tiny` is good for clear English. That is why every sentence can be heard again and corrected.

On a computer with two cores, `base` needs about a quarter of the length of a recording.

### Key points and tasks (optional)

With `GEMINI_API_KEY` set, a button sends the words of a transcript to Google Gemini and gets back a summary, key points and tasks. The endpoint accepts requests from this site only, refuses anything that looks like a file, keeps nothing, and lets one visitor ask six times an hour. The limit lives in the memory of each server, so set a spending limit for the key as well. The model is `gemini-3.5-flash-lite`: Google closed `gemini-2.5-flash` on 1 December 2026 and names this one as its successor.

## The recorder

Screen and microphone come from the browser, are mixed into one sound track, and are written in steps of a second. Chrome and Safari write MP4 where they can encode AAC, other browsers WebM. Afterwards FFmpeg puts the file in order without encoding it again, because browsers write recordings that don't say how long they are. Phones don't let websites record the screen, so there it records voices. The sound of the computer is available in Chrome and Edge.

## What else works

- Drop or choose MP4, MOV, WebM, MP3, M4A, WAV, OGG, FLAC, JPG, PNG, WebP and AVIF files. They are recognized by content, not by name. MKV, AVI and HEVC stay in the tray where the browser can't play them.
- Frames and a waveform for each clip, length, picture size and data rate, all read on the device. Recordings above 40 minutes or 300 MB go without a waveform, because decoding them would take too much memory.
- One playhead over all clips: drag it, use the arrow keys, or press play.
- A check of what this browser brings: threads, SIMD, WebGPU, screen recording.
- Search with `Ctrl K` or `⌘ K` in English or Indonesian (`kompres`, `transkrip`).
- Dark and daylight themes, a layout for one hand on a phone, installable, and every page opens without a connection.
- Guest mode by default. Accounts are shared with Deceng PDF. A guest never contacts the account server, except to load the sign-in form.

## Cross-origin isolation

Video work on more than one core needs shared memory, which browsers allow only with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`. Safari does not know `credentialless`, so there the video tools run on one core and take longer.

## Run it

You need Node.js 22 or later.

```bash
npm install
npm run dev          # http://localhost:3000, the first run downloads 290 MB of speech models
npm test             # unit tests, the real video engine, and the migrations with their policies on an embedded Postgres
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
| `GEMINI_API_KEY` | optional | Summaries of transcripts. Secret: it is read on the server only |
| `GEMINI_MODEL` | optional | Another Gemini model for summaries |

## Install it on a phone

- **Android:** open the site in Chrome, then menu, Install app.
- **iPhone and iPad:** open the site in Safari, then Share, Add to Home Screen.

## Stack

Next.js 15 (App Router, all pages static), React 19, TypeScript in strict mode, Tailwind CSS 4, Radix UI in the shadcn/ui style, Framer Motion, Zustand, ffmpeg.wasm 0.13, Transformers.js 4, Vercel AI SDK, Supabase, Vitest with PGlite.

## Licences of the engines

The app loads `@ffmpeg/core`, a build of FFmpeg with x264 and LAME, under **GPL-2.0-or-later**. Its source is at [ffmpegwasm/ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm). `scripts/copy-assets.mjs` copies it unchanged from npm into `public/ffmpeg` before each build.

The Whisper models are MIT (OpenAI), and their conversion by Xenova is Apache-2.0. ONNX Runtime is MIT. The example speech is from the inaugural address of John F. Kennedy, 1961, a work of the United States government in the public domain.

## Author

Designed and built by **Andi Bachdar Dachlan Daimina**: [portfolio](https://andi-bachdar-dd.vercel.app), [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380), [GitHub](https://github.com/ANDI-BACHDAR-DD). Built with the assistance of Claude (Anthropic).
