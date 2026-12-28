import type { ReactNode } from 'react';
import { DateField } from './DateField';

export interface FilterState {
  from: string; // AAAA-MM-JJ
  to: string;
  communes: string;
  deps: string;
  preset: string | null;
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Recule de n mois sans déborder : 31 mai − 3 mois = 28 février (et non 3 mars). */
function monthsAgo(n: number): Date {
  const d = new Date();
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d;
}

export const PRESETS: { id: string; label: string; range: () => [string, string] }[] = [
  { id: '30j', label: '30 derniers jours', range: () => { const d = new Date(); d.setDate(d.getDate() - 30); return [iso(d), iso(new Date())]; } },
  { id: '3m', label: '3 derniers mois', range: () => [iso(monthsAgo(3)), iso(new Date())] },
  { id: 'ytd', label: 'Depuis le 1er janvier', range: () => [`${new Date().getFullYear()}-01-01`, iso(new Date())] },
  { id: '12m', label: '12 derniers mois', range: () => [iso(monthsAgo(12)), iso(new Date())] },
];

export function defaultFilters(): FilterState {
  const [from, to] = PRESETS[3].range();
  return { from, to, communes: '', deps: '', preset: '12m' };
}

export function FiltersPanel({
  value,
  onChange,
  onSubmit,
  error,
  children,
}: {
  value: FilterState;
  onChange: (v: FilterState) => void;
  onSubmit: () => void;
  error: string | null;
  /** Bouton de recherche et son explication. */
  children: ReactNode;
}) {
  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });
  const chip = (label: string, on: boolean, patch: () => Partial<FilterState>) => (
    <button key={label} type="button" className="chip" aria-pressed={on} onClick={() => set(patch())}>
      {label}
    </button>
  );

  return (
    <form
      className="card flex flex-col gap-5 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h2 className="font-display text-lg font-medium text-white">Filtres</h2>

      <fieldset>
        <legend className="text-sm font-medium text-fg">Date d’autorisation</legend>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <DateField label="Du" value={value.from} max={value.to || undefined} onChange={(from) => set({ from, preset: null })} />
          <DateField label="Au" value={value.to} min={value.from || undefined} onChange={(to) => set({ to, preset: null })} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((p) =>
            chip(p.label, value.preset === p.id, () => {
              const [from, to] = p.range();
              return { from, to, preset: p.id };
            }),
          )}
          {chip('Toutes les dates', !value.from && !value.to, () => ({ from: '', to: '', preset: null }))}
        </div>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-[1.6fr_1fr]">
        <legend className="mb-2 text-sm font-medium text-fg">Lieu</legend>
        <label className="block text-sm text-muted">
          Communes (codes INSEE)
          <input className="field mt-1 tabular-nums" placeholder="12145, 12202" value={value.communes} onChange={(e) => set({ communes: e.target.value })} />
        </label>
        <label className="block text-sm text-muted">
          Départements
          <input className="field mt-1 tabular-nums" placeholder="12" value={value.deps} onChange={(e) => set({ deps: e.target.value })} />
        </label>
        <p className="text-xs text-muted sm:col-span-2">Laissez vide pour ne pas filtrer. Millau = 12145 (code INSEE, pas le code postal).</p>
      </fieldset>

      {error && <p role="alert" className="alert">{error}</p>}
      {children}
    </form>
  );
}
