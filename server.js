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
  const response = await fetch(`${FLASK_API_URL}${endpoint}`, { headers, signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new Error(`Flask service responded with ${response.status}`);
  return { configured: true, data: await response.json() };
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
      return json(res, 200, { status: 'ok', mode: FLASK_API_URL ? (backend.connected ? 'backend-connected' : 'backend-unavailable') : 'demo', backend });
    }

    if (requestUrl.pathname === '/api/search') {
      if (!FLASK_API_URL) return json(res, 503, { error: 'Python music backend is not configured. Demo search is available in the app.' });
      const query = requestUrl.searchParams.get('q') || '';
      if (!query.trim()) return json(res, 400, { error: 'Query parameter q is required.' });
      const result = await flaskFetch(`/search?q=${encodeURIComponent(query)}`);
      return json(res, 200, result.data);
    }

    const streamMatch = requestUrl.pathname.match(/^\/api\/stream\/([\w-]+)$/);
    if (streamMatch) {
      if (!FLASK_API_URL) return json(res, 503, { error: 'Python music backend is not configured.' });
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
