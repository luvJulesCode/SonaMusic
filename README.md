# Sona — Find your frequency

A full-stack music and social app with a Spotify-inspired listening experience and Shazam-style audio identification. Built with React 19, Vite, Express 5, and SQLite. All music, illustrations, and fonts are bundled locally; the default experience needs no API keys or external services.

## Run it

Requires **Node.js 24+** and npm.

```sh
npm ci
npm run dev
```

Vite serves the development interface on port **5173**, with API requests proxied to Express on **3001**. Start in this checkout; no worktree or external database is needed.

For a production build:

```sh
npm run build
npm start
```

Express serves the built app, catalog, and API together on port **3001**. `PORT` can override the production port. If running on a remote machine, use your platform’s supported port access. Microphone capture requires HTTPS or localhost.

## What works

- **Music:** 12 original, synthesized demo recordings with original cover art. Actual audio playback, seek, volume/mute, previous/next, shuffle, repeat, and a listening queue. Streaming supports HTTP range requests.
- **Discovery:** search by song, artist, album, or genre; mood and genre filters; curated mixes.
- **Library:** persistent liked songs, playlist creation and editing, adding/removing tracks, and playlist deletion.
- **Recognition:** capture seven seconds of real microphone audio or upload a sample. Spectral fingerprints match audio against the demo recordings, including short excerpts. Results are saved to discovery history and can be played directly. Silence and unrelated audio return no match.
- **Social:** share text and playable song posts, like posts, add comments, follow/unfollow listeners, and filter the feed to followed accounts. Permanent registered listeners can discover each other. Four labeled demo profiles provide initial content.
- **Accounts:** isolated demo sessions, registration, sign-in/out, and display-name editing. Registration preserves the demo user’s collection and posts. Passwords use salted scrypt hashes; opaque session tokens are hashed in SQLite and set as HttpOnly/SameSite cookies.
- **Responsive UI:** mobile navigation, playback and queue controls, keyboard search (`Cmd/Ctrl K`), playback shortcut (`Space` outside inputs), accessible labels, focus-trapped dialogs, and reduced-motion support.

The catalog contains short original instrumental demos, not licensed commercial recordings. Artist names and initial community profiles are fictional. Social actions and accounts are real and persist on this server. The feed refreshes on reload and after your mutations; it does not currently use live push updates.

## Optional recognition beyond the demo catalog

Local identification works without credentials and keeps recordings on the device. To identify commercial music, configure your own [AudD](https://audd.io/) account:

1. Copy `.env.example` to `.env` and set `AUDD_API_TOKEN` securely. `.env` is ignored by Git.
2. Restart the server. The startup scripts load `.env` and respect environment HTTP proxies.
3. If your environment restricts network access, allow outbound HTTPS to **api.audd.io** in its network settings.

The app tries local matching first. When AudD is configured and there is no local match, it uploads the sample to AudD through the server. The key never reaches the browser. External matches show metadata and discovery history; identifying a commercial song does not grant a license to stream it. AudD needs a usable key, network access, and provider quota. Live provider recognition is not verified without those credentials; its API integration is tested with a mocked upstream. Uploads are limited to 12 MB.

## Data and self-hosting

`data/sona.sqlite` is created on first startup and ignored by Git. Data survives restarts; mount `data/` on persistent storage when deploying. Back up SQLite with a SQLite-aware backup or stop the app before copying the database and its WAL files. `DATABASE_PATH` can select another location. Keep `.env` and database files private.

This is a working self-hosted MVP. Before operating a public music service, add licensed catalog ingestion, account recovery and verification, moderation/reporting, operational backups, and shared abuse controls. Authentication has a basic per-process rate limit; public demo creation and social actions need deployment-level quotas. Run behind HTTPS with trusted proxy settings appropriate to your host. There is no billing, commercial music license, or deployment automation included.

## Validation

```sh
npm test            # API, persistence, isolation, and actual audio fingerprint tests
npm run build       # production compilation
npm run test:e2e    # real Chromium browser workflows
```

Browser tests use `/usr/bin/chromium` when available, otherwise Playwright’s Chromium. Set `CHROMIUM_PATH` to use another installed executable, or run `npx playwright install chromium` to install Playwright’s browser. Tests start an isolated production server on port 3002 with an in-memory database, so build first. They exercise real playback, library changes, account persistence, social interactions, audio recognition, and mobile layout. Your running development server and saved database are left untouched.

The microphone test supplies the original WAV to Chromium’s fake audio input and verifies the complete capture → WebM recording → decoding → match pipeline. This validates software capture and matching; it does not establish accuracy with every physical microphone or noisy room.

`npm run format` formats source and documentation.

## Project layout

```text
src/                   React application, player, recognition, community UI
server/                Express API, sessions, SQLite schema and seed data
shared/catalog.json    Track metadata
public/audio/          Original WAV recordings and reference fingerprints
public/art/            Original SVG album covers and hero illustration
scripts/               Reproducible media generator
tests/                 API, recognition, and browser tests
```

Committed media requires no Python at runtime. To regenerate it, install NumPy into your own Python environment, then run `npm run generate:media`. The generator deterministically creates the audio, art, metadata, and matching fingerprints together; regenerate them as a set when changing recordings.

Code and original demo assets are available under the repository’s MIT license. Bundled open-source dependencies and fonts retain their own licenses.
