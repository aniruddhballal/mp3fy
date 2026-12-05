const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, readdir, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { until } = require('./electronHarness.cjs');

test('Windows obsolete installer event exits without opening or changing a profile', {
  skip: process.platform !== 'win32' || !process.env.MP3FY_TEST_APP,
  timeout: 15000,
}, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-installer-'));
  const env = { ...process.env, MP3FY_DISABLE_WINDOWS_DEFAULTS: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(process.env.MP3FY_TEST_APP, ['--squirrel-obsolete', `--user-data-dir=${profile}`], { env, stdio: 'ignore' });
  try {
    await until(() => child.exitCode !== null, 'installer event exits', 5000);
    assert.equal(child.exitCode, 0);
    const files = await readdir(profile);
    assert.ok(!files.some(file => file.startsWith('mp3fy-')), `Installer touched application data: ${files}`);
  } finally {
    if (child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await exited;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
