# RKM Music

A mobile-first personal music app prototype with a YouTube Music-inspired dark interface. The first version runs in demo mode with sample audio, client-side search, favorites, history, playlists, a persistent queue, and lock-screen media controls where supported.

## Run locally

Requires Node.js 20+.

```sh
npm start
```

Open `http://localhost:3000`. No dependencies or API keys are required.

## What works in demo mode

- Home sections, mood chips, search, Library tabs, and responsive bottom navigation.
- Play/pause, previous/next, seek, queue, mini-player, full-screen player, and automatic next track when a sample ends.
- Likes, playlist create/rename/delete, playlist membership, recent history, and queue saved in `localStorage`.
- Media Session metadata and supported lock-screen actions.
- API status indicator and error messages.

Demo entries are illustrative, not a licensed catalog. Playback uses public sample audio URLs and requires an internet connection. If a sample fails, the player reports the error and tries the next queued item.

## Node.js API and optional Flask integration

The Node server serves the frontend and exposes:

- `GET /api/health` — Node health and whether a Flask service is configured/reachable.
- `GET /api/search?q=...` — forwards a search to Flask when configured; returns `503` if it is not configured. Demo search is intentionally local in the browser and is not represented as a live YouTube search.
- `GET /api/stream/:videoId` — requests an audio URL from Flask; returns `503` if Flask is not configured.

Configure the bridge using environment variables (see `.env.example`). `FLASK_API_URL` is the base URL of a separately deployed service implementing the contract below. Node does not download audio and does not contain or expose secrets in frontend code.

### Flask API contract

The separate Python service should implement:

- `GET /health` → `{ "status": "ok" }`
- `GET /search?q=<query>` → `{ "items": [{ "id", "title", "artist", "duration", "thumbnail", "url" }] }`
- `GET /stream/<video_id>` → `{ "url": "https://...", "expiresAt": "ISO-8601" }`

The Flask integration is deliberately not bundled or simulated here. When deployed separately, implement the service with `yt-dlp` using YouTube `ytsearch` for search and extract an audio URL without downloading media files. Recommended requirements: 30-minute search cache, 50-minute extracted-URL cache, reject videos longer than 20 minutes, and optional `cookies.txt` support via a server-side environment/config path. Do not return or log cookies. Respect YouTube's terms and applicable copyright law, and protect the service with rate limits and access controls before public deployment. The audio URL can expire; on playback failure request a fresh URL and/or skip.

## Free-tier deployment

- **Render:** create a new Web Service from this GitHub repo, choose Node, build command `npm install` (or leave empty), start command `npm start`. Set `NODE_ENV=production`. The free instance may sleep when idle.
- **Railway / Fly.io:** deploy the Node service from GitHub and set the start command to `npm start`; check current free-tier availability and limits before deployment.
- For static hosting, the frontend can be deployed separately, but the Node API bridge and same-origin API routes require a server host or a configured reverse proxy.
- Deploy the Flask service separately, then set `FLASK_API_URL` on the Node host. Never put backend credentials or cookie paths in browser JavaScript.

Persistent user data currently lives in this browser's `localStorage`; it is not synced across devices and can be cleared by the browser.
