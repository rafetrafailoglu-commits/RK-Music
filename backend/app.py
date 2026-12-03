import os
import re
import threading
import time

import requests
import yt_dlp
from flask import Flask, Response, jsonify, request, stream_with_context

app = Flask(__name__)

CACHE_TTL_SECONDS = 30 * 60
STREAM_TTL_SECONDS = 20 * 60  # прямые ссылки YouTube живут несколько часов
MAX_RESULTS = 12
MAX_DURATION_SECONDS = 20 * 60
MAX_QUERY_LENGTH = 200
COOKIES_FILE = os.getenv('YTDLP_COOKIES_FILE', '').strip()
VIDEO_ID_RE = re.compile(r'[\w-]{11}')

_cache = {}
_cache_lock = threading.Lock()
_stream_cache = {}
_stream_lock = threading.Lock()


def base_options():
    options = {
        'quiet': True,
        'no_warnings': True,
        'skip_download': True,
        'noplaylist': True,
        'socket_timeout': 10,
    }
    if COOKIES_FILE:
        if not os.path.isfile(COOKIES_FILE):
            raise RuntimeError('Configured YTDLP_COOKIES_FILE does not exist on the server.')
        options['cookiefile'] = COOKIES_FILE
    return options


def best_thumbnail(info, video_id):
    thumbs = [t for t in (info.get('thumbnails') or []) if t.get('url') and t.get('width')]
    if thumbs:
        return max(thumbs, key=lambda t: t['width'] * (t.get('height') or 1))['url']
    return info.get('thumbnail') or f'https://i.ytimg.com/vi/{video_id}/hqdefault.jpg'


def get_stream_info(video_id, force=False):
    """Достаёт прямую ссылку на аудио и обложку через yt-dlp (с кэшем)."""
    now = time.time()
    if not force:
        with _stream_lock:
            cached = _stream_cache.get(video_id)
            if cached and cached['expires_at'] > now:
                return cached

    options = base_options()
    options['format'] = 'bestaudio[ext=m4a]/bestaudio/best'
    with yt_dlp.YoutubeDL(options) as ydl:
        info = ydl.extract_info(f'https://www.youtube.com/watch?v={video_id}', download=False)

    if not info or not info.get('url'):
        raise RuntimeError('Audio stream not found.')

    result = {
        'url': info['url'],
        'headers': info.get('http_headers') or {},
        'ext': info.get('ext') or 'm4a',
        'title': info.get('title'),
        'artist': info.get('channel') or info.get('uploader'),
        'duration': int(info.get('duration') or 0),
        'cover': best_thumbnail(info, video_id),
        'expires_at': time.time() + STREAM_TTL_SECONDS,
    }
    with _stream_lock:
        _stream_cache[video_id] = result
        if len(_stream_cache) > 200:
            for key in [k for k, v in _stream_cache.items() if v['expires_at'] <= time.time()]:
                _stream_cache.pop(key, None)
            while len(_stream_cache) > 200:
                _stream_cache.pop(next(iter(_stream_cache)))
    return result


def search_videos(query):
    cache_key = query.casefold()
    now = time.time()
    with _cache_lock:
        cached = _cache.get(cache_key)
        if cached and cached['expires_at'] > now:
            return cached['items']
        if cached:
            _cache.pop(cache_key, None)

    options = base_options()
    options.update({
        'extract_flat': 'in_playlist',
        'ignoreerrors': True,
        'playlistend': MAX_RESULTS,
    })

    with yt_dlp.YoutubeDL(options) as ydl:
        info = ydl.extract_info(f'ytsearch{MAX_RESULTS}:{query}', download=False)

    items = []
    for entry in (info or {}).get('entries') or []:
        if not entry:
            continue
        video_id = entry.get('id')
        if not video_id or not VIDEO_ID_RE.fullmatch(video_id):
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
            'coverUrl': f'/cover/{video_id}',
            'audioUrl': f'/audio/{video_id}',
        })

    with _cache_lock:
        _cache[cache_key] = {'items': items, 'expires_at': time.time() + CACHE_TTL_SECONDS}
        if len(_cache) > 500:
            expired = [k for k, v in _cache.items() if v['expires_at'] <= time.time()]
            for key in expired:
                _cache.pop(key, None)
        while len(_cache) > 500:
            _cache.pop(next(iter(_cache)))
    return items


def open_upstream(video_id, force=False):
    stream = get_stream_info(video_id, force=force)
    headers = dict(stream['headers'])
    range_header = request.headers.get('Range')
    if range_header:
        headers['Range'] = range_header
    upstream = requests.get(stream['url'], headers=headers, stream=True, timeout=(10, 30))
    return stream, upstream


@app.get('/health')
def health():
    return jsonify(status='ok', service='yt-dlp-audio')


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
        app.logger.exception('YouTube search failed')
        return jsonify(error=f'YouTube search failed: {str(error)[:300]}'), 502


@app.get('/meta/<video_id>')
def meta(video_id):
    if not VIDEO_ID_RE.fullmatch(video_id):
        return jsonify(error='Invalid video id.'), 400
    try:
        stream = get_stream_info(video_id)
    except Exception as error:
        app.logger.exception('Metadata extraction failed')
        return jsonify(error=f'Extraction failed: {str(error)[:300]}'), 502
    return jsonify(
        id=video_id,
        title=stream['title'],
        artist=stream['artist'],
        duration=stream['duration'],
        coverUrl=f'/cover/{video_id}',
        audioUrl=f'/audio/{video_id}',
    )


@app.get('/cover/<video_id>')
def cover(video_id):
    """Проксирует обложку (максимального доступного размера)."""
    if not VIDEO_ID_RE.fullmatch(video_id):
        return jsonify(error='Invalid video id.'), 400
    try:
        url = get_stream_info(video_id)['cover']
        upstream = requests.get(url, timeout=10)
        if upstream.status_code != 200:
            upstream = requests.get(f'https://i.ytimg.com/vi/{video_id}/hqdefault.jpg', timeout=10)
        return Response(
            upstream.content,
            mimetype=upstream.headers.get('Content-Type', 'image/jpeg'),
            headers={'Cache-Control': 'public, max-age=86400'},
        )
    except Exception as error:
        app.logger.exception('Cover extraction failed')
        return jsonify(error=f'Cover failed: {str(error)[:300]}'), 502


@app.get('/audio/<video_id>')
def audio(video_id):
    """Стримит аудио с поддержкой Range, чтобы работала перемотка в <audio>."""
    if not VIDEO_ID_RE.fullmatch(video_id):
        return jsonify(error='Invalid video id.'), 400
    try:
        stream, upstream = open_upstream(video_id)
        if upstream.status_code in (403, 404, 410):
            # ссылка протухла — извлекаем заново
            upstream.close()
            stream, upstream = open_upstream(video_id, force=True)
    except Exception as error:
        app.logger.exception('Audio extraction failed')
        return jsonify(error=f'Audio failed: {str(error)[:300]}'), 502

    passthrough = ('Content-Length', 'Content-Range', 'Accept-Ranges')
    headers = {k: upstream.headers[k] for k in passthrough if k in upstream.headers}
    headers.setdefault('Accept-Ranges', 'bytes')
    headers['Cache-Control'] = 'no-store'
    mimetype = upstream.headers.get('Content-Type') or (
        'audio/mp4' if stream['ext'] == 'm4a' else f"audio/{stream['ext']}"
    )
    return Response(
        stream_with_context(upstream.iter_content(chunk_size=64 * 1024)),
        status=upstream.status_code,
        mimetype=mimetype,
        headers=headers,
    )


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.getenv('PORT', '5000')), debug=False, threaded=True)
