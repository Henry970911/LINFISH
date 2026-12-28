import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('production entry point has no inline scripts and enforces script and frame policy', async () => {
  const html = await readFile(new URL('../dist/linfish-web/browser/index.html', import.meta.url), 'utf8');
  const headers = await readFile(new URL('../dist/linfish-web/browser/_headers', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0);
  assert.ok(scripts.every(([, attributes, content]) => /\bsrc\s*=/.test(attributes) && !content.trim()));
  assert.match(headers, /script-src 'self'/);
  assert.match(headers, /script-src-attr 'none'/);
  assert.match(headers, /frame-ancestors 'none'/);
});
