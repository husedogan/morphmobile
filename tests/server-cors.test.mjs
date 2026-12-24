import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();
const serverSource = fs.readFileSync(path.join(root, 'server.ts'), 'utf8').replace(/\r\n/g, '\n');

function extractApiMiddlewareBlock(source) {
  const start = source.indexOf("app.use('/api'");
  assert.notEqual(start, -1, "Expected app.use('/api', ...) middleware in server.ts");
  const end = source.indexOf('createApiRateLimiter', start);
  assert.notEqual(end, -1, 'Expected middleware block before createApiRateLimiter');
  return source.slice(start, end);
}

test('server.ts defines isTrustedApiOrigin with localhost, Capacitor, APP_URL, and MORPH_ALLOWED_ORIGINS checks without trusting spoofable headers', () => {
  assert.match(serverSource, /const isTrustedApiOrigin\s*=\s*\(req:\s*express\.Request\):\s*boolean/);
  assert.ok(serverSource.includes("origin === 'capacitor://localhost'"));
  assert.ok(serverSource.includes("origin === 'https://localhost'"));
  assert.ok(serverSource.includes("origin === 'http://localhost'"));
  assert.ok(serverSource.includes("originHostname === 'localhost'"));
  assert.ok(serverSource.includes("originHostname === '127.0.0.1'"));
  assert.ok(serverSource.includes('process.env.APP_URL'));
  assert.ok(serverSource.includes('process.env.MORPH_ALLOWED_ORIGINS'));
});

test('server.ts /api middleware sets required CORS headers for trusted origins', () => {
  const block = extractApiMiddlewareBlock(serverSource);
  assert.ok(block.includes('isTrustedApiOrigin(req)'), 'Middleware must reuse isTrustedApiOrigin(req)');
  assert.ok(block.includes("'Access-Control-Allow-Origin'"), 'Must set Access-Control-Allow-Origin');
  assert.ok(block.includes("'Vary', 'Origin'"), 'Must set Vary: Origin');
  assert.ok(
    block.includes("'Access-Control-Allow-Methods', 'GET, POST, OPTIONS'"),
    'Must allow GET, POST, OPTIONS'
  );
  assert.ok(
    block.includes("'Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Morph-Token'"),
    'Must allow Content-Type, Authorization, X-Morph-Token'
  );
});

test('server.ts /api middleware handles OPTIONS preflight (204 trusted / 403 untrusted) and preserves 403 CSRF guard', () => {
  const block = extractApiMiddlewareBlock(serverSource);
  assert.match(block, /req\.method\s*===\s*'OPTIONS'/);
  assert.match(block, /res\.status\(204\)\.end\(\)/);
  const status403Matches = block.match(/res\.status\(403\)/g) || [];
  assert.ok(
    status403Matches.length >= 2,
    'Must reject both untrusted OPTIONS preflight and untrusted mutating requests with 403'
  );
  assert.match(block, /req\.method\s*!==\s*'GET'\s*&&\s*req\.method\s*!==\s*'HEAD'/);
});
