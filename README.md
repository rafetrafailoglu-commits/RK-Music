# RKM Music

A mobile-first personal music app with a dark, YouTube Music-inspired interface. The demo catalog is built in; YouTube search uses a separately deployed Python Flask service with yt-dlp for metadata, then plays videos through YouTube's official embedded player.

## Run the Node app

Requires Node.js 20+.

```sh
npm start
```

Open `http://localhost:3000`. Without the Flask service configured, the application explicitly stays in demo mode.

## Enable YouTube search and playback

1. Deploy the Python service described in [`backend/README.md`](backend/README.md). It uses yt-dlp's `ytsearch` for public video metadata only; it does not download files or extract audio URLs.
2. Set `FLASK_API_URL` in the Node host's environment to the Flask service URL, for example `https://your-flask-service.example.com`.
3. Optionally set `FLASK_API_TOKEN` on Node and configure matching bearer-token verification on Flask before public deployment.
4. Redeploy/restart the Node app. `/api/health` reports whether Flask is reachable. Search for a song or artist and tap **Слушать** to use the official YouTube embed. Standard YouTube controls, attribution, and applicable ads remain in place. If embedding is unavailable, the result provides an open-on-YouTube link.

No YouTube Data API key is required. Search needs an internet connection and a running Flask service. The yt-dlp result cache is 30 minutes; known results longer than 20 minutes are filtered. The app does not extract direct audio URLs, strip ads, download copyrighted tracks, or impersonate a connected backend. YouTube and yt-dlp terms and restrictions apply.

## Demo features

- Home sections, mood filters, search, Library tabs, and responsive bottom navigation.
- Demo playback, queue, previous/next, seek, mini-player, full-screen player, and automatic next sample when a sample ends.
- Favorites, playlists, recent history, and queue saved in `localStorage`.
- Media Session metadata and supported lock-screen actions for demo tracks.

Demo entries and sample audio URLs are illustrative; playback requires internet. Browser `localStorage` is local to that browser/device, not cloud-synced.

## Deployment

- Deploy the Node app as a web service (start command `npm start`) and set `FLASK_API_URL` in the host's environment settings.
- Deploy Flask separately using `pip install -r backend/requirements.txt` and start with `python backend/app.py` or a production WSGI server such as Gunicorn (`gunicorn --bind 0.0.0.0:$PORT app:app`, with the backend directory as the working directory).
- Free-tier availability and persistent service behavior vary by provider; confirm current limits. If the Python instance sleeps while idle, the first search may take longer.
- Do not commit secrets, authentication cookies, or cookies.txt. Use host secret/environment configuration.
