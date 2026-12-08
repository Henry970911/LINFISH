// Isolated HTTP checks: starts a local API against an intentionally unreachable
// database. No real accounts, orders, uploads, or cloud resources are touched.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

const dll = process.env.LINFISH_TEST_DLL;
if (!dll) throw new Error('Set LINFISH_TEST_DLL to the isolated API build DLL.');
let processHandle, base;

before(async () => {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  base = `http://127.0.0.1:${port}`;
  processHandle = spawn('dotnet', [dll], {
    stdio: 'ignore',
    env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Production', RENDER: 'true', PORT: String(port),
      ConnectionStrings__DefaultConnection: 'Host=127.0.0.1;Port=1;Database=isolated;Username=isolated;Password=isolated;Timeout=1;Command Timeout=1',
      Auth__JwtKey: 'isolated-security-test-key-1234567890-abcdef',
      Database__RunInitializer: 'false', Images__RunCleanupWorker: 'false' },
  });
  for (let i = 0; i < 100; i++) {
    if (processHandle.exitCode !== null) throw new Error(`Test API exited: ${processHandle.exitCode}`);
    try { if ((await fetch(`${base}/health`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Test API failed to start.');
});
after(() => { processHandle?.kill(); });

test('unauthenticated and forged-token requests cannot reach private or admin actions', async () => {
  for (const [path, method] of [
    ['/api/members/me', 'GET'], ['/api/orders', 'GET'], ['/api/admin/members', 'GET'],
    ['/api/admin/settings/taxes', 'GET'], ['/api/orders/1/confirm-payment', 'POST'],
    ['/api/admin/commerce/products/1/images/upload', 'POST'],
  ]) {
    for (const token of [null, 'Bearer forged.header.signature']) {
      const response = await fetch(base + path, { method, headers: token ? { authorization: token } : {} });
      assert.equal(response.status, 401, `${method} ${path}`);
    }
  }
});

test('invalid image paths and oversized search inputs are rejected before database access', async () => {
  assert.equal((await fetch(`${base}/api/product-images/not-an-image.webp`)).status, 404);
  assert.equal((await fetch(`${base}/api/catalog/products?q=${'a'.repeat(121)}`)).status, 400);
  assert.equal((await fetch(`${base}/api/catalog/products?limit=102`)).status, 400);
});

test('password reset refuses oversized request bodies', async () => {
  const response = await fetch(`${base}/api/auth/forgot-password`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'a'.repeat(9000) }),
  });
  assert.equal(response.status, 413);
});

test('responses deny framing and cross-origin credential reads', async () => {
  const response = await fetch(`${base}/health`, { headers: { origin: 'https://attacker.example' } });
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('repeated invalid login attempts are rate limited', async () => {
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const response = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: '', password: '' }),
    });
    statuses.push(response.status);
  }
  assert.equal(statuses.at(-1), 429);
});
