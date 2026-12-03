const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { desktopRoot, launch, until } = require('./electronHarness.cjs');

test('launching the same profile twice keeps a single application instance', { timeout: 30000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-instance-')); let running, second;
  try {
    running = await launch(profile);
    const packaged = process.env.MP3FY_TEST_APP;
    const binary = packaged || require(path.join(desktopRoot, 'node_modules/electron'));
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    second = spawn(binary, [...(packaged ? [] : [desktopRoot]), `--user-data-dir=${profile}`], { env, stdio: 'ignore' });
    await until(() => second.exitCode !== null, 'second launch exits', 10000);
    assert.equal(second.exitCode, 0);
    assert.ok(await running.evaluate(`Boolean(document.querySelector('.app-shell'))`));
  } finally {
    if (second && second.exitCode === null) second.kill();
    await running?.stop(); await rm(profile, { recursive: true, force: true });
  }
});
