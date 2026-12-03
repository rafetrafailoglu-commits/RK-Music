# Python YouTube search service (metadata only)

This separately deployed Flask service uses yt-dlp's `ytsearch` extractor to find video metadata. It does not download media, extract audio URLs, or bypass YouTube's player. RKM Music plays results through YouTube's official embedded player.

## Run

Python 3.10+:

```sh
python -m venv .venv
. .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r backend/requirements.txt
python backend/app.py
```

The service listens on port 5000 by default. Configure the Node application with `FLASK_API_URL=http://localhost:5000` for local development. In production, use the deployed Flask HTTPS URL. Optional `FLASK_API_TOKEN` on Node is forwarded as a bearer token; add matching auth middleware before exposing this service publicly.

Optional: set `YTDLP_COOKIES_FILE` to a server-side cookies.txt path if you have a legitimate need for authenticated metadata. Do not commit the file or send it to the browser. The service does not need cookies for ordinary public search.

## API

- `GET /health` → `{ "status": "ok", "service": "yt-dlp-search" }`
- `GET /search?q=<query>` → `{ "items": [{ "id", "title", "artist", "duration", "thumbnail", "videoUrl" }] }`

Search results are cached in memory for 30 minutes. Known videos longer than 20 minutes are excluded. Search results are metadata only; playback is handled by the official YouTube embed in the web app. Follow YouTube's terms, yt-dlp's usage guidance, and applicable copyright law.
