import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();
const PORT = 3197;
const API_TOKEN = 'test-secret-123';

function httpRequest({method = 'GET', path: reqPath, headers = {}}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        method,
        path: reqPath,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function waitForServerReady(child, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`server.ts exited early with code ${child.exitCode}`);
    }
    try {
      const res = await httpRequest({method: 'GET', path: '/api/ping'});
      if (res.status === 200) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for server.ts on port ${PORT}`);
}

test('server.ts real HTTP behavior: CORS preflight, Host/XFH spoofing rejection, token auth, and XFF rate-limit hardening', async () => {
  const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const stderrChunks = [];
  const child = spawn(process.execPath, [tsxCli, 'server.ts'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'production',
      TRUST_PROXY: '0',
      MORPH_API_TOKEN: API_TOKEN,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr?.on('data', (d) => stderrChunks.push(d.toString('utf8')));

  try {
    await waitForServerReady(child);

    // 1. Trusted Origin OPTIONS preflight -> 204 + ACAO + Vary: Origin
    const trustedPreflight = await httpRequest({
      method: 'OPTIONS',
      path: '/api/ping',
      headers: {Origin: 'http://localhost:5173'},
    });
    assert.equal(trustedPreflight.status, 204);
    assert.equal(trustedPreflight.headers['access-control-allow-origin'], 'http://localhost:5173');
    assert.match(String(trustedPreflight.headers.vary || ''), /Origin/i);

    // 2. Spoofed X-Forwarded-Host OPTIONS preflight -> 403 (F-31)
    const spoofedXfh = await httpRequest({
      method: 'OPTIONS',
      path: '/api/ping',
      headers: {
        Origin: 'https://evil.example',
        'X-Forwarded-Host': 'evil.example',
      },
    });
    assert.equal(spoofedXfh.status, 403);
    assert.equal(spoofedXfh.headers['access-control-allow-origin'], undefined);

    // 3. Spoofed Host header OPTIONS preflight -> 403 (F-31)
    const spoofedHost = await httpRequest({
      method: 'OPTIONS',
      path: '/api/ping',
      headers: {
        Origin: 'https://evil.example',
        Host: 'evil.example',
      },
    });
    assert.equal(spoofedHost.status, 403);
    assert.equal(spoofedHost.headers['access-control-allow-origin'], undefined);

    // 4. GET /api/ping with trusted Origin -> 200 + { ok: true, ... }
    const pingRes = await httpRequest({
      method: 'GET',
      path: '/api/ping',
      headers: {Origin: 'http://localhost:5173'},
    });
    assert.equal(pingRes.status, 200);
    const pingBody = JSON.parse(pingRes.body);
    assert.equal(pingBody.ok, true);

    // 5. Missing X-Morph-Token on /api/idm-proxy -> 401 when MORPH_API_TOKEN is set
    const unauthRes = await httpRequest({
      method: 'GET',
      path: '/api/idm-proxy',
      headers: {Origin: 'http://localhost:5173'},
    });
    assert.equal(unauthRes.status, 401);

    // 6. Rotating X-Forwarded-For on /api/idm-proxy still hits 429 at request #46 (F-30)
    for (let i = 1; i <= 45; i += 1) {
      const r = await httpRequest({
        method: 'GET',
        path: '/api/idm-proxy',
        headers: {
          Origin: 'http://localhost:5173',
          'X-Morph-Token': API_TOKEN,
          'X-Forwarded-For': `198.51.100.${i}`,
        },
      });
      assert.notEqual(
        r.status,
        429,
        `Request #${i} should not be rate-limited yet (got ${r.status})`
      );
    }

    const req46 = await httpRequest({
      method: 'GET',
      path: '/api/idm-proxy',
      headers: {
        Origin: 'http://localhost:5173',
        'X-Morph-Token': API_TOKEN,
        'X-Forwarded-For': '198.51.100.46',
      },
    });
    assert.equal(req46.status, 429, `Request #46 must trigger 429 (stderr: ${stderrChunks.join('')})`);
    assert.ok(req46.headers['retry-after'], '429 response must include Retry-After header');
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
          resolve();
        }, 2000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }
});
