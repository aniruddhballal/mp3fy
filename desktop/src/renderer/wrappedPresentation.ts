export function listeningDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600), minutes = Math.floor(whole / 60) % 60, remainder = whole % 60;
  if (hours) return `${hours}h ${minutes}m ${remainder}s`;
  if (minutes) return `${minutes}m ${remainder}s`;
  return `${remainder}s`;
}
export function listeningShare(seconds: number, total: number): number {
  return total > 0 && Number.isFinite(seconds) && Number.isFinite(total) ? Math.max(0, Math.min(100, seconds / total * 100)) : 0;
}
export function shareLabel(seconds: number, total: number): string {
  const share = listeningShare(seconds, total);
  return share > 0 && share < 0.1 ? '<0.1%' : `${Number(share.toFixed(1))}%`;
}
