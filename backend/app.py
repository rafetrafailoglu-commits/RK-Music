import os
import re
import threading
import time
from flask import Flask, jsonify, request
import yt_dlp

app = Flask(__name__)
CACHE_TTL_SECONDS = 30 * 60
MAX_RESULTS = 12
MAX_DURATION_SECONDS = 20 * 60
MAX_QUERY_LENGTH = 200
COOKIES_FILE = os.getenv('YTDLP_COOKIES_FILE', '').strip()
_cache = {}
_cache_lock = threading.Lock()


def search_videos(query):
    cache_key = query.casefold()
    now = time.time()
    with _cache_lock:
        cached = _cache.get(cache_key)
        if cached and cached['expires_at'] > now:
            return cached['items']
        if cached:
            _cache.pop(cache_key, None)

    options = {
        'quiet': True,
        'no_warnings': True,
        'skip_download': True,
        'extract_flat': 'in_playlist',
        'ignoreerrors': True,
        'noplaylist': True,
        'socket_timeout': 10,
        'playlistend': MAX_RESULTS,
    }
    if COOKIES_FILE:
        if not os.path.isfile(COOKIES_FILE):
            raise RuntimeError('Configured YTDLP_COOKIES_FILE does not exist on the server.')
        options['cookiefile'] = COOKIES_FILE

    # yt-dlp is used only to find public video metadata. No media files or
    # direct audio URLs are downloaded or returned.
    with yt_dlp.YoutubeDL(options) as ydl:
        info = ydl.extract_info(f'ytsearch{MAX_RESULTS}:{query}', download=False)

    items = []
    for entry in (info or {}).get('entries') or []:
        if not entry:
            continue
        video_id = entry.get('id')
        if not video_id or not re.fullmatch(r'[\w-]{11}', video_id):
            continue
        duration = entry.get('duration') or 0
        if duration and duration > MAX_DURATION_SECONDS:
            continue
        title = entry.get('title') or 'YouTube video'
        channel = entry.get('channel') or entry.get('uploader') or 'YouTube'
        thumbnail = entry.get('thumbnail') or f'https://i.ytimg.com/vi/{video_id}/hqdefault.jpg'
        items.append({
            'id': video_id,
            'title': title[:300],
            'artist': channel[:200],
            'duration': int(duration),
            'thumbnail': thumbnail,
            'videoUrl': f'https://www.youtube.com/watch?v={video_id}',
        })

    with _cache_lock:
        _cache[cache_key] = {'items': items, 'expires_at': time.time() + CACHE_TTL_SECONDS}
        if len(_cache) > 500:
            expired = [key for key, value in _cache.items() if value['expires_at'] <= time.time()]
            for key in expired:
                _cache.pop(key, None)
            while len(_cache) > 500:
                _cache.pop(next(iter(_cache)))
    return items


@app.get('/health')
def health():
    return jsonify(status='ok', service='yt-dlp-search')


@app.get('/search')
def search():
    query = (request.args.get('q') or '').strip()
    if not query:
        return jsonify(error='Query parameter q is required.'), 400
    if len(query) > MAX_QUERY_LENGTH:
        return jsonify(error=f'Search query must be {MAX_QUERY_LENGTH} characters or fewer.'), 400
    try:
        return jsonify(items=search_videos(query))
    except Exception as error:
        app.logger.exception('YouTube metadata search failed')
        return jsonify(error=f'YouTube search failed: {str(error)[:300]}'), 502


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.getenv('PORT', '5000')), debug=False)
