import type { ListSort } from '../library/sort';
import { Icon } from './Icon';

export function SortHeader({ field, label, text, sort, onSort, disabled = false }: {
  field: 'title' | 'album' | 'trackNumber';
  label: string;
  text: string;
  sort: ListSort;
  onSort: () => void;
  disabled?: boolean;
}) {
  const active = sort.field === field;
  const nextAction = !active ? 'Sort ascending' : sort.direction === 'asc' ? 'Sort descending' : 'Restore original order';
  return (
    <button className="column-sort" type="button" data-sort-field={field} data-sort-direction={active ? sort.direction : 'none'} aria-label={`Sort by ${label}`} aria-description={active ? `Sorted ${sort.direction === 'asc' ? 'ascending' : 'descending'}. ${nextAction}.` : nextAction} aria-pressed={active} disabled={disabled} title={disabled ? 'Track-number sorting requires every song to belong to the same album' : `${label}: ${nextAction}`} onClick={onSort}>
      {text}
      {active ? <Icon name={sort.direction === 'asc' ? 'arrow-up' : 'arrow-down'} size={12} /> : null}
    </button>
  );
}
