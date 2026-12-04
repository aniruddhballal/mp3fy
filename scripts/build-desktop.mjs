import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const repositoryRoot = path.resolve(import.meta.dirname, '..');
const desktopRoot = path.join(repositoryRoot, 'desktop');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const desktopPackage = JSON.parse(readFileSync(path.join(desktopRoot, 'package.json'), 'utf8'));
const targets = {
  windows: { platform: 'win32', makeScript: 'make' },
  ubuntu: { platform: 'linux', makeScript: 'make:ubuntu' },
  mac: { platform: 'darwin', makeScript: 'make' },
};
const targetName = process.argv[2];
const target = targets[targetName];

if (!target) {
  console.error('Choose one build target: windows, ubuntu, or mac.');
  process.exit(1);
}
if (process.platform !== target.platform) {
  console.error(`The ${targetName} build must run on ${target.platform}; this system is ${process.platform}.`);
  process.exit(1);
}

function run(args) {
  const result = spawnSync(npm, args, { cwd: repositoryRoot, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(path.join(desktopRoot, 'node_modules', '.bin', 'electron-forge'))) {
  console.log('Installing desktop dependencies...');
  run(['--prefix', 'desktop', 'ci']);
}

run(['--prefix', 'desktop', 'run', 'typecheck']);
run(['--prefix', 'desktop', 'test']);

console.log(`Building mp3fy desktop ${desktopPackage.version} for ${targetName}...`);
run(['--prefix', 'desktop', 'run', target.makeScript]);

console.log('\nDesktop build complete. Artifacts are under:');
console.log(path.join(desktopRoot, 'out', 'make'));
