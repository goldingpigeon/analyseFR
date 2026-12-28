/** Icônes au trait, une seule famille dans toute l'application. */
const PATHS = {
  download: 'M10 3v10M6 9.5l4 4 4-4M4 17h12',
  upload: 'M10 13V3M6 6.5l4-4 4 4M4 17h12',
  copy: 'M7 7h9v9H7zM4 13V4h9',
  refresh: 'M16 10a6 6 0 1 1-1.8-4.3M16 3v3.5h-3.5',
  search: 'M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM13.2 13.2 17 17',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  close: 'M5 5l10 10M15 5 5 15',
  check: 'M4 10.5l4 4 8-9',
  menu: 'M3 5h14M3 10h14M3 15h9',
  arrowRight: 'M4 10h12M11 5l5 5-5 5',
  arrowLeft: 'M16 10H4M9 5l-5 5 5 5',
  arrowUp: 'M10 16V4M5 9l5-5 5 5',
  chevronUp: 'M5 12l5-5 5 5',
  chevronDown: 'M5 8l5 5 5-5',
  edit: 'M13.5 3.5l3 3L7 16H4v-3l9.5-9.5z',
  trash: 'M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10',
  database: 'M4 5.5C4 4 7 3 10 3s6 1 6 2.5S13 8 10 8 4 7 4 5.5zM4 5.5v9C4 16 7 17 10 17s6-1 6-2.5v-9M4 10c0 1.5 3 2.5 6 2.500s6-1 6-2.5',
  map: 'M10 17s5.5-4.7 5.5-9A5.5 5.5 0 0 0 4.5 8c0 4.3 5.5 9 5.5 9zM10 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  file: 'M5 3h7l3 3v11H5zM12 3v3h3M8 10h4M8 13h4',
  lock: 'M5 9h10v8H5zM7 9V6.500a3 3 0 0 1 6 0V9',
  calendar: 'M3.5 5h13v12h-13zM3.5 8.500h13M7 3v4M13 3v4',
  panel: 'M4.500 4h11A1.500 1.500 0 0 1 17 5.500v9a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 3 14.500v-9A1.500 1.500 0 0 1 4.500 4zM7.500 4v12',
  compose: 'M9.500 4H5.500A1.500 1.500 0 0 0 4 5.500v9A1.500 1.500 0 0 0 5.500 16h9a1.500 1.500 0 0 0 1.500-1.500V10.500M15 3.300l1.700 1.700-6.700 6.700-2.300.6.600-2.300z',
  chat: 'M10 4c4 0 7 2.500 7 5.700s-3 5.700-7 5.700a8.500 8.500 0 0 1-2.300-.3L4 16.500l.8-2.800A5.200 5.200 0 0 1 3 9.700C3 6.500 6 4 10 4z',
  dots: 'M5 10h.01M10 10h.01M15 10h.01',
  sparkle: 'M10 3c.7 4.200 2.800 6.300 7 7-4.200.7-6.300 2.800-7 7-.7-4.200-2.800-6.300-7-7 4.200-.7 6.300-2.800 7-7z',
  table: 'M3 4h14v12H3zM3 8h14M8 8v8',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-4' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
