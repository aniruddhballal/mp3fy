#!/usr/bin/env python3
"""Respect GNOME's idle policy while Chromium holds its audio screensaver lock.

Read-only settings and an event-driven Mutter idle watch; no global timeouts,
input events, inhibitor removal, or changes to the audio player.
"""
import sys


def idle_policy(settings):
    delay = settings['idle_delay']
    if delay <= 0:
        return None
    lock = settings['lock_enabled'] and not settings['disable_lock']
    return (delay + (settings['lock_delay'] if lock else 0)) * 1000, 'lock' if lock else 'blank'


class IdleGuard:
    def __init__(self, backend):
        self.backend = backend
        self.watch = None
        self.policy = None
        backend.on_settings_changed(self.refresh)
        backend.on_inhibitors_changed(self.check)
        self.refresh()

    def refresh(self):
        if self.watch is not None:
            self.backend.remove_watch(self.watch)
            self.watch = None
        self.policy = idle_policy(self.backend.settings())
        if self.policy is not None:
            self.watch = self.backend.add_watch(self.policy[0], self.check)
            self.check()

    def check(self):
        if self.policy is None:
            return
        deadline, action = self.policy
        # Preserve presentations, videos and other intentional idle inhibitors.
        if self.backend.idle_inhibited() or self.backend.screensaver_active():
            return
        # Recheck physical input idle time immediately before activation.
        if self.backend.idle_ms() >= deadline:
            self.backend.activate(action)


class GnomeBackend:
    def __init__(self):
        import gi
        gi.require_version('Gio', '2.0')
        from gi.repository import Gio, GLib
        self.GLib = GLib
        self.Gio = Gio
        self.session_settings = Gio.Settings.new('org.gnome.desktop.session')
        self.screen_settings = Gio.Settings.new('org.gnome.desktop.screensaver')
        self.lock_settings = Gio.Settings.new('org.gnome.desktop.lockdown')
        self.idle = self.proxy('org.gnome.Mutter.IdleMonitor', '/org/gnome/Mutter/IdleMonitor/Core', 'org.gnome.Mutter.IdleMonitor')
        self.session = self.proxy('org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager')
        self.screen = self.proxy('org.gnome.ScreenSaver', '/org/gnome/ScreenSaver', 'org.gnome.ScreenSaver')
        if not all(proxy.get_name_owner() for proxy in (self.idle, self.session, self.screen)):
            raise RuntimeError('GNOME idle services are unavailable')
        self.callbacks = {}
        self.idle.connect('g-signal', self.watch_fired)

    def proxy(self, name, path, interface):
        return self.Gio.DBusProxy.new_for_bus_sync(self.Gio.BusType.SESSION, self.Gio.DBusProxyFlags.DO_NOT_AUTO_START, None, name, path, interface, None)

    def call(self, proxy, method, signature=None, values=None):
        args = self.GLib.Variant(signature, values) if signature else None
        result = proxy.call_sync(method, args, self.Gio.DBusCallFlags.NONE, 3000, None)
        return result.unpack()

    def settings(self):
        return {'idle_delay': self.session_settings.get_uint('idle-delay'), 'lock_enabled': self.screen_settings.get_boolean('lock-enabled'), 'lock_delay': self.screen_settings.get_uint('lock-delay'), 'disable_lock': self.lock_settings.get_boolean('disable-lock-screen')}

    def on_settings_changed(self, callback):
        for settings in (self.session_settings, self.screen_settings, self.lock_settings):
            settings.connect('changed', lambda *_: callback())

    def on_inhibitors_changed(self, callback):
        self.session.connect('g-signal', lambda _proxy, _sender, signal, _params: callback() if signal == 'InhibitorRemoved' else None)

    def add_watch(self, delay, callback):
        watch = self.call(self.idle, 'AddIdleWatch', '(t)', (delay,))[0]
        self.callbacks[watch] = callback
        return watch

    def remove_watch(self, watch):
        self.callbacks.pop(watch, None)
        self.call(self.idle, 'RemoveWatch', '(u)', (watch,))

    def watch_fired(self, _proxy, _sender, signal, params):
        if signal == 'WatchFired':
            callback = self.callbacks.get(params.unpack()[0])
            if callback:
                callback()

    def idle_inhibited(self):
        return self.call(self.session, 'IsInhibited', '(u)', (8,))[0]

    def screensaver_active(self):
        return self.call(self.screen, 'GetActive')[0]

    def idle_ms(self):
        return self.call(self.idle, 'GetIdletime')[0]

    def activate(self, action):
        if action == 'lock':
            self.call(self.screen, 'Lock')
        else:
            self.call(self.screen, 'SetActive', '(b)', (True,))

    def run(self):
        self.GLib.MainLoop().run()


if __name__ == '__main__':
    try:
        backend = GnomeBackend()
        guard = IdleGuard(backend)
        backend.run()
    except Exception as error:
        print('GNOME idle guard: ' + str(error), file=sys.stderr)
        sys.exit(1)
