import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { createGnomeIdleGuard } from '../src/gnomeIdleGuard';
class FakeChild extends EventEmitter {
  stderr = new EventEmitter();
  killed = false;
  kill() { this.killed = true; return true; }
}
test('GNOME idle helper starts only for audible GNOME/Linux playback and is stopped on pause/close', () => {
  const children: FakeChild[] = [];
  const start = () => { const child = new FakeChild(); children.push(child); return child; };
  const guard = createGnomeIdleGuard('linux', 'ubuntu:GNOME', '/script', start);
  guard.setAudible(false); assert.equal(children.length, 0);
  guard.setAudible(true); guard.setAudible(true); assert.equal(children.length, 1);
  guard.setAudible(false); assert.ok(children[0].killed);
  guard.setAudible(true); assert.equal(children.length, 2);
  children[0].emit('exit', 0); guard.setAudible(true); assert.equal(children.length, 2, 'old child exit cannot replace the active helper');
  guard.stop(); assert.ok(children[1].killed);
  createGnomeIdleGuard('win32', 'GNOME', '/script', start).setAudible(true);
  createGnomeIdleGuard('darwin', 'GNOME', '/script', start).setAudible(true);
  createGnomeIdleGuard('linux', 'KDE', '/script', start).setAudible(true);
  assert.equal(children.length, 2);
});
test('missing GNOME support fails open without retries or interrupting playback', () => {
  const child = new FakeChild(); const messages: string[] = [];
  const guard = createGnomeIdleGuard('linux', 'GNOME', '/script', () => child, value => messages.push(value));
  guard.setAudible(true); child.emit('error', new Error('python unavailable'));
  assert.equal(messages.length, 1); guard.stop();
});
test('GNOME policy honors disabled idle/lock, lock delay, other inhibitors and real user activity', { skip: process.platform !== 'linux' }, () => {
  execFileSync('python3', ['-B', path.join(import.meta.dirname, 'gnome_idle_guard_test.py')], { stdio: 'pipe' });
});
