/** Marque : trois colonnes de la carte en relief. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg viewBox="0 0 24 24" className="size-7 shrink-0" aria-hidden>
        <path d="M5 20v-5M12 20V9.500M19 20V5" stroke="#2f6fff" strokeWidth="2.600" strokeLinecap="round" />
        <circle cx="5" cy="13.500" r="2.300" fill="#8cbeff" />
        <circle cx="12" cy="8.500" r="2.300" fill="#c4dcff" />
        <circle cx="19" cy="4.500" r="2.300" fill="#fff" />
      </svg>
      <span className={`font-display text-xl font-semibold text-white ${compact ? 'max-md:sr-only' : ''}`}>analyseFR</span>
    </span>
  );
}
