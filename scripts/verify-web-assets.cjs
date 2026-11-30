'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

async function main() {
  const root = path.resolve(__dirname, '..');
  const input = process.argv[2];
  assert(input, 'Usage: node scripts/verify-web-assets.cjs https://chat.example.com');
  const url = new URL(input);
  assert(url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/', 'Expected an HTTPS root URL');
  const origin = url.origin;
  const digest = data => crypto.createHash('sha256').update(data).digest('hex');
  const assets = [];
  for (const name of fs.readdirSync(path.join(root, 'dist/web'))) {
    const response = await fetch(origin + '/' + name, { signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, 200, name + ' HTTP status');
    const actual = digest(Buffer.from(await response.arrayBuffer()));
    const expected = digest(fs.readFileSync(path.join(root, 'dist/web', name)));
    assert.equal(actual, expected, name + ' differs from local build');
    if (name === 'render.html') {
      assert.match(response.headers.get('content-security-policy'), /sandbox allow-scripts/);
      assert.match(response.headers.get('content-security-policy'), /connect-src 'none'/);
    }
    if (name === 'plugin-frame.html') {
      assert.match(response.headers.get('content-security-policy'), /sandbox allow-scripts allow-forms allow-modals/);
      assert.match(response.headers.get('content-security-policy'), /connect-src 'none'/);
      assert.match(response.headers.get('content-security-policy'), /form-action 'none'/);
    }
    if (name === 'index.html') {
      assert.match(response.headers.get('content-security-policy'), /frame-src 'self'/);
    }
    assets.push({ name, sha256: actual });
  }
  const result = { time: new Date().toISOString(), origin, tlsVerified: true, assets, previewSandboxVerified: true };
  fs.writeFileSync(path.join(root, 'output/rendering-public-assets.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
