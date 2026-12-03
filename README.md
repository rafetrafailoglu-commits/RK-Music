# RKM Music

A mobile-first personal music app with a dark, YouTube Music-inspired interface. The demo catalog includes sample audio; YouTube search and playback use the official YouTube Data API and embedded player when configured.

## Run locally

Requires Node.js 20+.

```sh
npm start
```

Open `http://localhost:3000`. No npm dependencies are required. Without API configuration, the app clearly stays in demo mode.

## Enable YouTube search and playback

1. In Google Cloud Console, create/select a project and enable **YouTube Data API v3**.
2. Create an API key. Restrict it to YouTube Data API v3 and, where practical, restrict usage to your deployment's server IP / approved environment.
3. Set `YOUTUBE_API_KEY` as a secret environment variable on the Node host (or in a local, untracked `.env` loaded by your chosen runtime). Do not put it in `public/` or commit it to GitHub. Restart/redeploy the Node service.
4. Open Search and enter a song or artist. Search results are fetched server-side from YouTube; tap **Слушать** to play the video inside YouTube's official embedded player. Standard YouTube controls and applicable ads/attribution remain in place. If embedding is unavailable, use the provided open-on-YouTube link.

The app does not download, extract, proxy, or strip audio from YouTube. It uses the official API for video metadata and the YouTube embedded player for playback. The key stays on the server. Google API quota and YouTube API terms apply. Search requires an internet connection and a valid key; demo catalog search remains available when the query field is empty.

`GET /api/health` reports whether the YouTube key is configured. `GET /api/search?q=...` searches embeddable YouTube videos (with a short in-memory cache). Search failures and quota errors appear in the interface.

## Existing demo features

- Home sections, mood filters, search, Library tabs, and responsive bottom navigation.
- Demo playback, queue, previous/next, seek, mini-player, full-screen player, and automatic next sample when a sample ends.
- Favorites, playlists, recent history, and queue saved in `localStorage`.
- Media Session metadata and supported lock-screen actions for demo tracks.

Demo entries and sample audio URLs are illustrative; playback needs an internet connection. Browser `localStorage` is local to that browser/device, not cloud-synced.

## Optional Python integration interface

The Node server can also forward searches and audio URL requests to a separately deployed Flask service if `YOUTUBE_API_KEY` is not set and `FLASK_API_URL` is configured. This is a separate integration path and is not required for official YouTube embedded playback. Node does not claim that a Python service is running when it is not configured.

Expected service endpoints:

- `GET /health` → `{ "status": "ok" }`
- `GET /search?q=<query>` → `{ "items": [{ "id", "title", "artist", "duration", "thumbnail", "url" }] }`
- `GET /stream/<video_id>` → `{ "url": "https://...", "expiresAt": "ISO-8601" }`

The previous design brief's optional yt-dlp service requirements (YouTube `ytsearch`, no file downloads, 30-minute search cache, 50-minute extracted URL cache, 20-minute duration limit, optional server-side cookies file) are only a contract for a separately deployed service; this repository does not implement or run that extractor. Prefer official YouTube embeds for playback and follow YouTube's terms and applicable copyright law.

## Free-tier deployment

- **Render:** create a Web Service from this repo, choose Node, use start command `npm start`, and set the `YOUTUBE_API_KEY` secret in Environment. Check the current plan limits; free instances may sleep when idle.
- Other Node hosts may work; confirm current free-tier and outbound network limits. Add the same server-side environment variable in the host dashboard.
- If deploying Flask separately, set `FLASK_API_URL` (and optional `FLASK_API_TOKEN`) in the Node host; never put tokens or cookies in frontend code.
