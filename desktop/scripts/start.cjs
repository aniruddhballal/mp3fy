const path = require('node:path');
const { spawnSync } = require('node:child_process');

function createLaunch({ version = process.versions.node, executable = process.execPath, environment = process.env, args = process.argv.slice(2) } = {}) {
  const [major, minor] = version.split('.').map(Number);
  const env = { ...environment };
  // Editor terminals can set this, which makes Electron run as a Node CLI.
  delete env.ELECTRON_RUN_AS_NODE;
  // Do not inherit another npm exec invocation's command selection.
  delete env.npm_config_call;
  delete env.npm_config_package;
  const cwd = path.resolve(__dirname, '..');
  if (major < 22 || (major === 22 && minor < 12)) {
    if (!env.npm_execpath) throw new Error('Start the desktop app with npm start.');
    return {
      command: executable,
      args: [env.npm_execpath, 'exec', '--yes', '--prefer-offline', '--package=node@22', '--', 'node', __filename, ...args],
      options: { cwd, env, stdio: 'inherit' },
      bootstrap: true,
    };
  }
  // Forge also launches Node subprocesses; keep them on this supported runtime.
  const pathKey = Object.keys(env).find(key => key.toLowerCase() === 'path') || 'PATH';
  env[pathKey] = [path.dirname(executable), env[pathKey]].filter(Boolean).join(path.delimiter);
  return {
    command: executable,
    args: [require.resolve('@electron-forge/cli/dist/electron-forge.js'), 'start', ...args],
    options: { cwd, env, stdio: 'inherit' },
    bootstrap: false,
  };
}

if (require.main === module) {
  try {
    const launch = createLaunch();
    if (launch.bootstrap) console.log('Using Node 22 for the desktop app (downloaded once, then cached by npm).');
    const result = spawnSync(launch.command, launch.args, launch.options);
    if (result.error) throw result.error;
    process.exitCode = result.status ?? (result.signal === 'SIGINT' ? 130 : 1);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { createLaunch };
