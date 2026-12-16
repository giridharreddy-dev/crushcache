import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildPages } from '../tools/build-pages.mjs';

test('index.html enforces strict script-src CSP and loads external modules without inline scripts', async () => {
  const html = await readFile(path.resolve('index.html'), 'utf8');
  assert.match(html, /<meta\s+http-equiv="Content-Security-Policy"/i);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /<script src="src\/flames\.js"><\/script>/);
  assert.match(html, /<script src="src\/app\.js"><\/script>/);
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), false);
});

test('buildPages produces browser-only bundle with static scripts and .nojekyll', async () => {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'crushcache-pages-'));
  const outDir = path.join(tempRoot, 'dist-pages');

  try {
    await buildPages({ rootDir: process.cwd(), outDir });

    const builtHtml = await readFile(path.join(outDir, 'index.html'), 'utf8');
    assert.ok(builtHtml.includes('<html lang="en" data-hosting="browser-only">'));
    assert.ok(builtHtml.includes('https://giridharreddy-dev.github.io/crushcache/'));
    assert.ok(builtHtml.includes('CrushCache — Browser-only entertainment demo'));
    assert.ok(builtHtml.includes('Browser-only demo · use nicknames.'));
    assert.equal(builtHtml.includes('LoveLeak'), false);

    await access(path.join(outDir, '.nojekyll'));
    await access(path.join(outDir, 'src', 'flames.js'));
    await access(path.join(outDir, 'src', 'app.js'));
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('buildPages throws if required marker is missing from index.html', async () => {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'crushcache-bad-'));
  try {
    await writeFile(path.join(tempRoot, 'index.html'), '<html><body>broken</body></html>', 'utf8');
    await assert.rejects(
      () => buildPages({ rootDir: tempRoot, outDir: path.join(tempRoot, 'out') }),
      /Expected template marker missing/
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
