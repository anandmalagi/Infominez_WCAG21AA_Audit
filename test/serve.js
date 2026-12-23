// Minimal static server for the fixture site (used by tests and manual runs).
const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path');
const root = path.join(__dirname, 'fixtures', 'site');
const types = { '.html': 'text/html; charset=utf-8', '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
function serve(port = 0) {
  const server = http.createServer((req, res) => {
    const p = req.url === '/' ? '/index.html' : req.url.split('?')[0];
    const f = path.join(root, path.normalize(p));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}
module.exports = { serve };
if (require.main === module) serve(4321).then(() => console.log('fixture site at http://127.0.0.1:4321'));
