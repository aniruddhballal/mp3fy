import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import config from '../forge.config';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerDeb } from '@electron-forge/maker-deb';

const root = path.resolve(import.meta.dirname, '../..');
const assets = path.join(root, 'desktop/assets');
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

test('packaging verifies Electron archives using the installed package checksums', () => {
  const checksums = JSON.parse(readFileSync(require.resolve('electron/checksums.json'), 'utf8'));
  assert.deepEqual(config.packagerConfig?.download?.checksums, checksums);
  assert.equal(config.packagerConfig?.download?.unsafelyDisableChecksums, undefined);
  const version = JSON.parse(readFileSync(require.resolve('electron/package.json'), 'utf8')).version;
  assert.match(checksums[`electron-v${version}-win32-x64.zip`], /^[0-9a-f]{64}$/);
});

test('desktop icon assets derive from the current Android logo and background', () => {
  const app = JSON.parse(readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
  const manifest = JSON.parse(readFileSync(path.join(assets, 'icon-source.json'), 'utf8'));
  assert.equal(manifest.source, app.android.adaptiveIcon.foregroundImage.replace(/^\.\//, ''));
  assert.equal(manifest.sourceSha256, hash(readFileSync(path.join(root, manifest.source))));
  assert.equal(manifest.background, app.android.adaptiveIcon.backgroundColor);
  for (const [file, expected] of Object.entries(manifest.files)) {
    assert.equal(hash(readFileSync(path.join(assets, file))), expected);
  }
});

test('Windows ICO and macOS ICNS contain complete native resolutions of the shared logo', () => {
  const ico = readFileSync(path.join(assets, 'icon.ico'));
  assert.equal(ico.readUInt16LE(2), 1);
  const count = ico.readUInt16LE(4);
  assert.equal(count, 7);
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16;
    const size = ico[entry] || 256;
    sizes.push(size);
    const bytes = ico.subarray(ico.readUInt32LE(entry + 12), ico.readUInt32LE(entry + 12) + ico.readUInt32LE(entry + 8));
    if (size === 256) {
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
      assert.equal(bytes.readUInt32BE(16), size);
      assert.equal(bytes.readUInt32BE(20), size);
    } else {
      assert.equal(bytes.readUInt32LE(0), 40);
      assert.equal(bytes.readUInt32LE(4), size);
      assert.equal(bytes.readUInt32LE(8), size * 2);
      assert.equal(bytes.readUInt16LE(14), 32);
      assert.equal(bytes.length, 40 + size * size * 4 + Math.ceil(size / 32) * 4 * size);
    }
  }
  assert.deepEqual(sizes, [16, 24, 32, 48, 64, 128, 256]);
  const icns = readFileSync(path.join(assets, 'icon.icns'));
  assert.equal(icns.subarray(0, 4).toString(), 'icns');
  assert.equal(icns.readUInt32BE(4), icns.length);
  const chunks: Record<string, number> = { icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024 };
  for (let offset = 8; offset < icns.length;) {
    const type = icns.subarray(offset, offset + 4).toString();
    const length = icns.readUInt32BE(offset + 4);
    assert.ok(length > 8 && offset + length <= icns.length);
    const png = icns.subarray(offset + 8, offset + length);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), chunks[type]);
    delete chunks[type];
    offset += length;
  }
  assert.deepEqual(chunks, {});
});

test('desktop packager and installers use the shared native icons', async () => {
  assert.equal(config.packagerConfig?.icon, path.join(assets, 'icon'));
  assert.deepEqual(config.packagerConfig?.extraResource, [path.join(assets, 'icon.png'), path.join(assets, 'icon.ico'), path.join(assets, 'gnome-idle-guard.py')]);
  const squirrel = config.makers?.find(maker => maker instanceof MakerSquirrel) as MakerSquirrel;
  await squirrel.prepareConfig('x64');
  assert.equal(squirrel.config.setupIcon, path.join(assets, 'icon.ico'));
  assert.equal(squirrel.config.iconUrl, 'https://raw.githubusercontent.com/aniruddhballal/mp3fy/main/assets/icon.png');
  const deb = config.makers?.find(maker => maker instanceof MakerDeb) as MakerDeb;
  await deb.prepareConfig('x64');
  assert.equal(deb.config.options?.icon, path.join(assets, 'icon.png'));
  assert.equal(deb.config.options?.desktopTemplate, path.join(assets, 'linux-desktop.ejs'));
  assert.match(readFileSync(deb.config.options!.desktopTemplate!, 'utf8'), /^StartupWMClass=mp3fy$/m);
});
