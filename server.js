const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const FLASK_API_URL = (process.env.FLASK_API_URL || '').replace(/\/$/, '');
const FLASK_API_TOKEN = process.env.FLASK_API_TOKEN || '';
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || '';
const searchCache = new Map();
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon'
};

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function flaskFetch(endpoint) {
  if (!FLASK_API_URL) return { configured: false };
  const headers = { Accept: 'application/json' };
  if (FLASK_API_TOKEN) headers.Authorization = `Bearer ${FLASK_API_TOKEN}`;
  const response = await fetch(`${FLASK_API_URL}${endpoint}`, { headers, signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new Error(`Flask service responded with ${response.status}`);
  return { configured: true, data: await response.json() };
}

async function youtubeSearch(query) {
  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.items;
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.search = new URLSearchParams({
    part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true',
    maxResults: '12', q: query, key: YOUTUBE_API_KEY
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
  const body = await response.json();
  if (!response.ok) {
    const reason = body?.error?.errors?.[0]?.reason;
    const message = reason === 'quotaExceeded'
      ? 'YouTube search quota exceeded. Try again later.'
      : (body?.error?.message || `YouTube API responded with ${response.status}`);
    throw new Error(message);
  }
  const items = (body.items || []).map(({ id, snippet }) => ({
    id: id.videoId,
    title: snippet.title,
    artist: snippet.channelTitle,
    duration: 0,
    thumbnail: snippet.thumbnails?.high?.url || snippet.thumbnails?.medium?.url || snippet.thumbnails?.default?.url || '',
    videoUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(id.videoId)}`,
    source: 'youtube'
  }));
  searchCache.set(cacheKey, { items, expiresAt: Date.now() + 5 * 60 * 1000 });
  if (searchCache.size > 200) {
    const oldestKey = searchCache.keys().next().value;
    searchCache.delete(oldestKey);
  }
  return items;
}

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (requestUrl.pathname === '/api/health') {
      let flask = { configured: Boolean(FLASK_API_URL), connected: false };
      if (FLASK_API_URL) {
        try {
          await flaskFetch('/health');
          flask.connected = true;
        } catch (error) {
          flask.error = error.message;
        }
      }
      return json(res, 200, {
        status: 'ok', mode: YOUTUBE_API_KEY ? 'youtube' : (FLASK_API_URL ? 'flask' : 'demo'),
        youtube: { configured: Boolean(YOUTUBE_API_KEY) },
        backend: flask
      });
    }

    if (requestUrl.pathname === '/api/search') {
      const query = (requestUrl.searchParams.get('q') || '').trim();
      if (!query) return json(res, 400, { error: 'Query parameter q is required.' });
      if (query.length > 200) return json(res, 400, { error: 'Search query must be 200 characters or fewer.' });
      if (YOUTUBE_API_KEY) return json(res, 200, { items: await youtubeSearch(query), source: 'youtube' });
      if (FLASK_API_URL) {
        const result = await flaskFetch(`/search?q=${encodeURIComponent(query)}`);
        return json(res, 200, { ...result.data, source: 'flask' });
      }
      return json(res, 503, { error: 'YouTube search is not configured. Add YOUTUBE_API_KEY to the Node.js server environment. Demo search is still available.' });
    }

    const streamMatch = requestUrl.pathname.match(/^\/api\/stream\/([\w-]+)$/);
    if (streamMatch) {
      if (!FLASK_API_URL) return json(res, 503, { error: 'The separate Python backend is not configured.' });
      const result = await flaskFetch(`/stream/${encodeURIComponent(streamMatch[1])}`);
      return json(res, 200, result.data);
    }

    let pathname = decodeURIComponent(requestUrl.pathname);
    if (pathname === '/') pathname = '/index.html';
    const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
    if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) return json(res, 403, { error: 'Forbidden' });
    fs.readFile(filePath, (error, content) => {
      if (error) return json(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      res.end(content);
    });
  } catch (error) {
    json(res, 502, { error: error.message || 'Backend request failed.' });
  }
});

server.listen(PORT, '0.0.0.0', () => console.log(`RKM Music listening on port ${PORT}`));
