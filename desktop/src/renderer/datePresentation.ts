// Format stored calendar dates directly, avoiding timezone-dependent Date parsing.
export function displayDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return match ? `${match[3]} ${match[2]} ${match[1]}` : day;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function displayWrappedDate(day: string, platform: string): string {
  if (platform !== 'linux') return displayDate(day);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const month = MONTH_NAMES[Number(match[2]) - 1];
  const date = Number(match[3]);
  return month && date >= 1 && date <= 31 ? `${date} ${month} ${match[1]}` : day;
}

export function displayTimestamp(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const day = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `${displayDate(day)} ${date.toLocaleTimeString('en-IN', { hour12: false })}`;
}
