export type IconName =
  | 'add'
  | 'arrow-down'
  | 'arrow-up'
  | 'check'
  | 'close'
  | 'download'
  | 'edit'
  | 'folder'
  | 'grip'
  | 'home'
  | 'image'
  | 'list'
  | 'music'
  | 'artist'
  | 'text-sort'
  | 'next'
  | 'pause'
  | 'play'
  | 'previous'
  | 'queue'
  | 'repeat'
  | 'repeat-one'
  | 'shuffle'
  | 'timer'
  | 'upload';

const paths: Record<IconName, string[]> = {
  add: ['M12 5v14', 'M5 12h14'],
  'arrow-down': ['M12 5v14', 'm19 12-7 7-7-7'],
  'arrow-up': ['M12 19V5', 'm5 12 7-7 7 7'],
  check: ['m5 12 4 4L19 6'],
  close: ['m6 6 12 12', 'M18 6 6 18'],
  download: ['M12 3v12', 'm7 10 5 5 5-5', 'M5 21h14'],
  edit: ['M4 20h4L19 9l-4-4L4 16v4Z', 'm13.5 6.5 4 4'],
  folder: ['M3 6h6l2 2h10v11H3V6Z'],
  grip: ['M8 5h.01', 'M16 5h.01', 'M8 12h.01', 'M16 12h.01', 'M8 19h.01', 'M16 19h.01'],
  artist: ['M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6', 'M3 20v-2a5 5 0 0 1 10 0v2', 'M17 7h4', 'M17 12h4', 'M17 17h4'],
  'text-sort': ['M3 19 7 5l4 14', 'M4.5 14h5', 'M17 4v15', 'm14 16 3 3 3-3'],
  home: ['m3 11 9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  image: ['M4 5h16v14H4V5Z', 'm4 16 5-5 4 4 3-3 4 4', 'M9 9h.01'],
  list: ['M5 6h14', 'M5 12h14', 'M5 18h14', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  music: ['M9 18V5l10-2v13', 'M9 9l10-2', 'M6 18a3 3 0 1 0 3 3', 'M16 16a3 3 0 1 0 3 3'],
  next: ['M18 5v14', 'm6 6 9 6-9 6Z'],
  pause: ['M8 5v14', 'M16 5v14'],
  play: ['m8 5 11 7-11 7V5Z'],
  previous: ['M6 5v14', 'm18 6-9 6 9 6V6Z'],
  queue: ['M4 5h11', 'M4 9h11', 'M4 13h7', 'M17 14h3', 'M17 18h3', 'M17 16v4'],
  repeat: ['m17 2 4 4-4 4', 'M3 11V8a2 2 0 0 1 2-2h16', 'm7 22-4-4 4-4', 'M21 13v3a2 2 0 0 1-2 2H3'],
  'repeat-one': ['m17 2 4 4-4 4', 'M3 11V8a2 2 0 0 1 2-2h16', 'm7 22-4-4 4-4', 'M21 13v3a2 2 0 0 1-2 2H3', 'm10 10 2-1v6', 'M10 15h4'],
  shuffle: ['M16 3h5v5', 'M4 4l16 16', 'M20 16v5h-5', 'M4 20l5-5', 'M15 9l3-3'],
  timer: ['M10 2h4', 'M12 14V8', 'M5.5 5.5 4 4', 'M18.5 5.5 20 4', 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z'],
  upload: ['M12 15V3', 'm7 8 5-5 5 5', 'M5 21h14'],
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" className="icon-svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" strokeLinejoin="miter">
      {paths[name].map((path, index) => <path d={path} key={`${name}-${index}`} />)}
    </svg>
  );
}
