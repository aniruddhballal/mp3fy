export function PlayingBars({ playing }: { playing: boolean }) {
  return (
    <span className={`playing-bars${playing ? ' is-playing' : ''}`} role="img" aria-label={playing ? 'Playing' : 'Paused'}>
      <span /><span /><span />
    </span>
  );
}
