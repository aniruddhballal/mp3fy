import type { WrappedPeriod } from './wrappedStore';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Android supports historical period keys as well as the current calendar tabs.
// Keep a retained month imprecise rather than inventing its first listening day.
export function wrappedSincePeriod(period: WrappedPeriod, key: string, historyStart: string | null): string | null {
  if (period === 'all') return historyStart;
  const start = period === 'year' ? `${key}-01-01` : period === 'month' ? `${key}-01` : key;
  let end = start;
  if (period === 'year') end = `${key}-12-31`;
  else if (period === 'month') {
    const [year, month] = key.split('-').map(Number);
    end = dayKey(new Date(year, month, 0));
  } else if (period === 'week') {
    const [year, month, day] = key.split('-').map(Number);
    end = dayKey(new Date(year, month - 1, day + 6));
  }
  if (historyStart) {
    const earliest = historyStart.length === 7 ? `${historyStart}-01` : historyStart;
    if (earliest >= start && earliest <= end) return historyStart;
  }
  return start;
}

export function wrappedStartDateLabel(period: string): string {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(period);
  if (!match) return period;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return period;
  if (!match[3]) return `${month} ${match[1]}`;
  const day = Number(match[3]);
  return day >= 1 && day <= 31 ? `${day} ${month} ${match[1]}` : period;
}
