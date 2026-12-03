import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createLaunch } from '../scripts/start.cjs';

test('old system Node bootstraps a supported runtime through npm without shell quoting', () => {
  for (const version of ['18.19.1', '20.19.0', '22.11.0']) {
    const launch = createLaunch({ version, executable: '/usr/bin/node', environment: { npm_execpath: '/npm with spaces/npm-cli.js', npm_config_call: 'some other command' }, args: ['--', '--user-data-dir=/profile with spaces'] });
    assert.equal(launch.bootstrap, true);
    assert.equal(launch.args[0], '/npm with spaces/npm-cli.js');
    assert.ok(launch.args.includes('--package=node@22'));
    assert.equal(launch.args.at(-1), '--user-data-dir=/profile with spaces');
    assert.equal(launch.options.env.npm_config_call, undefined);
  }
});

test('supported Node launches Forge directly from desktop with a clean Electron environment', () => {
  for (const version of ['22.12.0', '22.23.5', '24.0.0']) {
    const environment = { ELECTRON_RUN_AS_NODE: '1', PATH: '/usr/bin' };
    const launch = createLaunch({ version, executable: '/supported/node', environment, args: ['--help'] });
    assert.equal(launch.bootstrap, false);
    assert.deepEqual(launch.args.slice(1), ['start', '--help']);
    assert.equal(launch.options.env.ELECTRON_RUN_AS_NODE, undefined);
    assert.equal(launch.options.env.PATH.split(path.delimiter)[0], '/supported');
    assert.equal(launch.options.cwd, path.resolve(import.meta.dirname, '..'));
    assert.equal(environment.ELECTRON_RUN_AS_NODE, '1');
  }
});
