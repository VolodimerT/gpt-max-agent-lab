import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const broker = createRequire(new URL('../sdk-broker-smoke/package.json', import.meta.url));
const miniflare = createRequire(broker.resolve('miniflare'));
const coreUtils = createRequire(broker.resolve('@esbuild-kit/core-utils'));
const image = miniflare('sharp');
const versions = {
  miniflare: broker('miniflare/package.json').version,
  sharp: image.versions.sharp,
  undici: miniflare('undici/package.json').version,
  esbuild: coreUtils('esbuild').version,
};
assert.deepEqual(versions, {miniflare:'4.20260730.0',sharp:'0.35.5',undici:'7.30.1',esbuild:'0.25.12'});

const png = await image({
  create: {width: 1, height: 1, channels: 3, background: '#112233'},
}).png().toBuffer();
assert.equal((await image(png).metadata()).width, 1);

const server = createServer((_, response) => response.end('C7 loopback'));
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
try {
  const {request} = miniflare('undici');
  const response = await request('http://127.0.0.1:' + server.address().port, {
    headersTimeout: 3000, bodyTimeout: 3000,
  });
  assert.equal(response.statusCode, 200);
  assert.equal(await response.body.text(), 'C7 loopback');
} finally {
  await new Promise(resolve => server.close(resolve));
}

const dir = mkdtempSync(join(tmpdir(), 'gptmax-c7-loader-'));
try {
  const entry = join(dir, 'probe.mts');
  writeFileSync(entry, 'const n: number = 42; console.log(n);\n');
  const loader = broker.resolve('@esbuild-kit/esm-loader');
  const child = spawnSync(process.execPath, ['--loader', loader, entry], {
    encoding:'utf8', timeout:5000,
  });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout.trim(), '42');
} finally {
  rmSync(dir, {recursive:true, force:true});
}

console.log(JSON.stringify({versions, native_png:'PASS', undici_loopback:'PASS', legacy_ts_loader:'PASS'}));
