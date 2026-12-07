"""Exercise the real Mutter idle watch without locking or blanking the desktop."""
import importlib.util
import math
import sys
spec = importlib.util.spec_from_file_location('idle_guard', sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
backend = module.GnomeBackend()
initial = backend.idle_ms()
# A private test policy only: no GSettings are written and activate is replaced.
deadline = math.ceil(initial / 1000) + 1
backend.settings = lambda: {'idle_delay': deadline, 'lock_enabled': True, 'lock_delay': 0, 'disable_lock': False}
backend.screensaver_active = lambda: False
loop = backend.GLib.MainLoop()
def activate(action):
    print('IDLE_ACTION:' + action, flush=True)
    loop.quit()
backend.activate = activate
module.IdleGuard(backend)
print('READY', flush=True)
backend.GLib.timeout_add(7000, lambda: (print('USER_ACTIVE_OR_OTHER_INHIBITOR', flush=True), loop.quit(), False)[-1])
loop.run()
