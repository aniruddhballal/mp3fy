import { spawn, type ChildProcess } from 'node:child_process';

type Child = Pick<ChildProcess, 'once' | 'kill' | 'stderr'>;
export function createGnomeIdleGuard(platform: string, desktop: string, script: string,
  start: () => Child = () => spawn('/usr/bin/python3', [script], { stdio: ['ignore', 'ignore', 'pipe'] }),
  report: (message: string) => void = message => console.error(message)) {
  const supported = platform === 'linux' && desktop.toLowerCase().split(':').includes('gnome');
  let child: Child | undefined;
  function stop() { const current = child; child = undefined; current?.kill(); }
  return {
    stop,
    setAudible(audible: boolean) {
      if (!audible) { stop(); return; }
      if (!supported || child) return;
      const current = start(); child = current;
      let error = '';
      current.stderr?.on('data', data => { error = (error + data.toString()).slice(-2000); });
      current.once('error', cause => { if (child === current) { child = undefined; report(`GNOME idle guard unavailable: ${cause.message}`); } });
      current.once('exit', (code) => { if (child === current) { child = undefined; if (code) report(error || `GNOME idle guard exited (${code})`); } });
    },
  };
}
