import importlib.util
import pathlib
import unittest
spec = importlib.util.spec_from_file_location('idle_guard', pathlib.Path(__file__).parents[1] / 'assets/gnome-idle-guard.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class Backend:
    def __init__(self):
        self.config = {'idle_delay': 300, 'lock_enabled': True, 'lock_delay': 0, 'disable_lock': False}
        self.idle = 0
        self.inhibited = False
        self.active = False
        self.actions = []
        self.watches = {}
        self.removed = []
        self.next_id = 0
    def settings(self): return self.config
    def on_settings_changed(self, callback): self.settings_changed = callback
    def on_inhibitors_changed(self, callback): self.inhibitors_changed = callback
    def add_watch(self, delay, callback):
        self.next_id += 1
        self.watches[self.next_id] = (delay, callback)
        return self.next_id
    def remove_watch(self, watch): self.removed.append(watch); self.watches.pop(watch)
    def idle_ms(self): return self.idle
    def idle_inhibited(self): return self.inhibited
    def screensaver_active(self): return self.active
    def activate(self, action): self.actions.append(action); self.active = True

class Tests(unittest.TestCase):
    def test_real_idle_and_existing_screen_state(self):
        b = Backend(); g = module.IdleGuard(b)
        self.assertEqual(b.watches[g.watch][0], 300000)
        b.idle = 299999; g.check(); self.assertEqual(b.actions, [])
        b.idle = 300000; g.check(); self.assertEqual(b.actions, ['lock'])
        g.check(); self.assertEqual(b.actions, ['lock'])
        b.active = False; b.idle = 0; g.check(); self.assertEqual(b.actions, ['lock'])
    def test_other_application_inhibitors(self):
        b = Backend(); b.idle = 400000; b.inhibited = True; g = module.IdleGuard(b)
        self.assertEqual(b.actions, [])
        b.inhibited = False; b.inhibitors_changed(); self.assertEqual(b.actions, ['lock'])
    def test_idle_disabled_and_live_settings_changes(self):
        b = Backend(); g = module.IdleGuard(b); old = g.watch
        b.config['idle_delay'] = 0; b.settings_changed(); self.assertIn(old, b.removed); self.assertIsNone(g.watch)
        b.idle = 999999; g.check(); self.assertEqual(b.actions, [])
        b.config['idle_delay'] = 600; b.idle = 0; b.settings_changed(); self.assertEqual(b.watches[g.watch][0], 600000)
    def test_delay_and_no_forced_password_when_lock_is_disabled(self):
        b = Backend(); b.config['lock_delay'] = 30; g = module.IdleGuard(b)
        b.idle = 300000; g.check(); self.assertEqual(b.actions, [])
        b.idle = 330000; g.check(); self.assertEqual(b.actions, ['lock'])
        for key in ['lock_enabled', 'disable_lock']:
            b = Backend(); b.config[key] = key != 'lock_enabled'; b.idle = 300000
            module.IdleGuard(b); self.assertEqual(b.actions, ['blank'])

if __name__ == '__main__': unittest.main()
