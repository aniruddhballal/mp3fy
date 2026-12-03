// Keep the newest snapshot while a write is in flight; never queue every tick.
export function createBufferedWriter<T>(write: (state: T) => Promise<void>, delayMs = 1000) {
  let latest: T;
  let revision = 0;
  let savedRevision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> | undefined;

  const flush = async (): Promise<void> => {
    if (timer) { clearTimeout(timer); timer = undefined; }
    if (writing) { await writing; return flush(); }
    if (savedRevision === revision) return;
    writing = (async () => {
      while (savedRevision !== revision) {
        const targetRevision = revision;
        await write(latest);
        savedRevision = targetRevision;
      }
    })();
    try { await writing; } finally { writing = undefined; }
  };

  return {
    stage(state: T) {
      latest = state;
      revision++;
      if (!timer) {
        timer = setTimeout(() => { timer = undefined; void flush().catch(error => console.error('Could not save desktop state:', error)); }, delayMs);
        timer.unref?.();
      }
    },
    flush,
  };
}
