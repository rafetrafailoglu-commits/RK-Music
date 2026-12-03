const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const FLASK_API_URL = (process.env.FLASK_API_URL || '').replace(/\/$/, '');
const FLASK_API_TOKEN = process.env.FLASK_API_TOKEN || '';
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
  const response = await fetch(`${FLASK_API_URL}${endpoint}`, { headers, signal: AbortSignal.timeout(10000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Flask service responded with ${response.status}`);
  return { configured: true, data };
}

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (requestUrl.pathname === '/api/health') {
      let backend = { configured: Boolean(FLASK_API_URL), connected: false };
      if (FLASK_API_URL) {
        try {
          await flaskFetch('/health');
          backend.connected = true;
        } catch (error) {
          backend.error = error.message;
        }
      }
      return json(res, 200, { status: 'ok', mode: backend.connected ? 'yt-dlp-search' : 'demo', backend });
    }

    if (requestUrl.pathname === '/api/search') {
      const query = (requestUrl.searchParams.get('q') || '').trim();
      if (!query) return json(res, 400, { error: 'Query parameter q is required.' });
      if (query.length > 200) return json(res, 400, { error: 'Search query must be 200 characters or fewer.' });
      if (!FLASK_API_URL) {
        return json(res, 503, { error: 'YouTube search is not configured. Deploy the Python Flask/yt-dlp service and set FLASK_API_URL. Demo search is available when the search field is empty.' });
      }
      const result = await flaskFetch(`/search?q=${encodeURIComponent(query)}`);
      return json(res, 200, { ...result.data, source: 'yt-dlp' });
    }

    // Deliberately do not proxy/extract audio streams. YouTube playback uses its official embed.
    if (/^\/api\/stream\//.test(requestUrl.pathname)) {
      return json(res, 501, { error: 'Direct audio extraction is not supported. Use the official YouTube embedded player.' });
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
