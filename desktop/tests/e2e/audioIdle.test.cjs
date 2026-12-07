const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { realpathSync } = require('node:fs');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { launch, until } = require('./electronHarness.cjs');
const call = (destination, object, method) => execFileSync('gdbus', ['call', '--session', '--dest', destination, '--object-path', object, '--method', method], { encoding: 'utf8' });
const inhibitors = () => call('org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager.GetInhibitors').match(/\/org\/gnome\/SessionManager\/Inhibitor\d+/g) || [];
function tone() {
  const samples = 16000 * 3, wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(300 * Math.sin(2 * Math.PI * 440 * i / 16000)), 44 + i * 2);
  return 'data:audio/wav;base64,' + wav.toString('base64');
}
test('Linux audio keeps playing without inhibiting GNOME idle locking, and releases its suspend lock on pause', { timeout: 45000, skip: process.platform !== 'linux' || !process.env.DBUS_SESSION_BUS_ADDRESS }, async t => {
  let baseline;
  try { baseline = new Set(inhibitors()); execFileSync('pactl', ['info'], { stdio: 'ignore' }); }
  catch { t.skip('Requires GNOME session D-Bus and PulseAudio/PipeWire'); return; }
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-audio-idle-'));
  const sink = 'mp3fy_test_' + process.pid;
  const moduleId = execFileSync('pactl', ['load-module', 'module-null-sink', `sink_name=${sink}`], { encoding: 'utf8' }).trim();
  const previousSink = process.env.PULSE_SINK;
  let running, probe;
  const previousDesktop = process.env.XDG_CURRENT_DESKTOP;
  try {
    process.env.PULSE_SINK = sink;
    // Exercise lock activation through a safe probe, never lock a developer's desktop in tests.
    process.env.XDG_CURRENT_DESKTOP = 'mp3fy-regression';
    running = await launch(profile);
    if (previousSink === undefined) delete process.env.PULSE_SINK; else process.env.PULSE_SINK = previousSink;
    if (previousDesktop === undefined) delete process.env.XDG_CURRENT_DESKTOP; else process.env.XDG_CURRENT_DESKTOP = previousDesktop;
    await running.evaluate(`window.__idleTestAudio=new Audio(${JSON.stringify(tone())});window.__idleTestAudio.loop=true;window.__idleTestAudio.play()`);
    const locks = await until(() => { const added = inhibitors().filter(id => !baseline.has(id)); return added.length ? added : null; }, 'audio suspend inhibitor');
    const flags = locks.map(id => Number(call('org.gnome.SessionManager', id, 'org.gnome.SessionManager.Inhibitor.GetFlags').match(/uint32 (\d+)/)[1]));
    t.diagnostic(`Electron ${await running.evaluate('window.mp3fyDesktop.version')}; audio inhibitor flags: ${flags.join(', ')}`);
    assert.ok(flags.every(value => (value & 8) === 0), 'Audio-only playback must not inhibit GNOME idle/screen locking');
    assert.ok(flags.some(value => (value & 4) !== 0), 'Playback should still prevent automatic machine suspend');
    const binary = process.env.MP3FY_TEST_APP;
    const script = binary ? path.join(path.dirname(realpathSync(binary)), 'resources/gnome-idle-guard.py') : path.join(__dirname, '../../assets/gnome-idle-guard.py');
    let events = '';
    probe = spawn('/usr/bin/python3', ['-B', path.join(__dirname, '../fixtures/gnome_idle_probe.py'), script], { stdio: ['ignore', 'pipe', 'pipe'] });
    probe.stdout.on('data', data => { events += data; });
    probe.stderr.on('data', data => { events += data; });
    await until(() => events.includes('IDLE_ACTION:lock') || events.includes('USER_ACTIVE_OR_OTHER_INHIBITOR'), 'Mutter idle callback', 10000);
    assert.ok(events.includes('IDLE_ACTION:lock'), `Idle watch did not fire; physical input or another inhibitor may have interrupted the test: ${events}`);
    const first = await running.evaluate('window.__idleTestAudio.currentTime');
    await until(() => running.evaluate(`!window.__idleTestAudio.paused && window.__idleTestAudio.currentTime>${first + 0.15}`), 'audio continues with screen locking allowed');
    await running.evaluate('window.__idleTestAudio.pause()');
    await until(() => locks.every(id => !inhibitors().includes(id)), 'release audio suspend inhibitor', 20000);
  } finally {
    if (previousSink === undefined) delete process.env.PULSE_SINK; else process.env.PULSE_SINK = previousSink;
    if (previousDesktop === undefined) delete process.env.XDG_CURRENT_DESKTOP; else process.env.XDG_CURRENT_DESKTOP = previousDesktop;
    probe?.kill();
    await running?.stop();
    execFileSync('pactl', ['unload-module', moduleId]);
    await rm(profile, { recursive: true, force: true });
  }
});
