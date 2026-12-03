// Format stored calendar dates directly, avoiding timezone-dependent Date parsing.
export function displayDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return match ? `${match[3]} ${match[2]} ${match[1]}` : day;
}

export function displayTimestamp(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const day = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `${displayDate(day)} ${date.toLocaleTimeString('en-IN', { hour12: false })}`;
}
