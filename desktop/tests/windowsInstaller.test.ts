import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { spawn } from 'node:child_process';
import test from 'node:test';
import { handleWindowsInstallerEvent } from '../src/windowsInstaller';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('Windows install and update replace the cached uninstall icon with the bundled logo', { skip: process.platform !== 'win32' }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mp3fy-installer-icon-'));
  try {
    const appFolder = path.join(root, 'app-0.1.5');
    await mkdir(appFolder);
    const source = path.resolve(import.meta.dirname, '../assets/icon.ico');
    const bytes = await readFile(source);
    for (const event of ['--squirrel-install', '--squirrel-updated']) {
      await writeFile(path.join(root, 'app.ico'), 'previous icon');
      const child = new EventEmitter();
      const launch = (() => child) as typeof spawn;
      assert.equal(handleWindowsInstallerEvent('win32', ['app', event], path.join(appFolder, 'mp3fy.exe'), () => {}, launch, source), true);
      assert.deepEqual(await readFile(path.join(root, 'app.ico')), bytes);
      child.emit('close', 0);
    }
  } finally { await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});

test('Windows install/update/remove manage shortcuts and quit only after Update.exe finishes', () => {
  for (const event of ['install', 'updated', 'uninstall']) {
    const child = new EventEmitter();
    let quits = 0;
    const launch = ((file, args, options) => {
      assert.equal(file, 'C:\\Users\\Test User\\AppData\\Local\\mp3fy\\Update.exe');
      assert.deepEqual(args, [event === 'uninstall' ? '--removeShortcut' : '--createShortcut', 'mp3fy.exe']);
      assert.deepEqual(options, { windowsHide: true });
      return child;
    }) as typeof spawn;
    assert.equal(handleWindowsInstallerEvent('win32', ['app', `--squirrel-${event}`], 'C:\\Users\\Test User\\AppData\\Local\\mp3fy\\app-0.1.4\\mp3fy.exe', () => quits++, launch), true);
    assert.equal(quits, 0);
    child.emit('close', 0);
    assert.equal(quits, 1);
  }
});

test('obsolete quits immediately; normal launches, first run and other platforms continue', () => {
  let quits = 0;
  const unexpectedSpawn = (() => { throw new Error('Unexpected shortcut command'); }) as typeof spawn;
  assert.equal(handleWindowsInstallerEvent('win32', ['app', '--squirrel-obsolete'], 'app', () => quits++, unexpectedSpawn), true);
  assert.equal(quits, 1);
  for (const [platform, flag] of [['win32', '--squirrel-firstrun'], ['win32', ''], ['linux', '--squirrel-install'], ['darwin', '--squirrel-uninstall']]) {
    assert.equal(handleWindowsInstallerEvent(platform, ['app', flag], 'app', () => quits++, unexpectedSpawn), false);
  }
  assert.equal(quits, 1);
});
