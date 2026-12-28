import { CountUp } from './CountUp';
import { fmtDate } from '../lib/fr';

export function Summary({ total, communes, latest }: { total: number; communes: number; latest: number }) {
  const items = [
    { label: total > 1 ? 'permis trouvés' : 'permis trouvé', value: <CountUp value={total} /> },
    { label: communes > 1 ? 'communes' : 'commune', value: <CountUp value={communes} /> },
    { label: 'permis le plus récent', value: <span className="tabular-nums">{fmtDate(latest)}</span> },
  ];
  return (
    <dl className="card grid grid-cols-2 sm:grid-cols-3 sm:divide-x sm:divide-white/8">
      {items.map((c, i) => (
        <div key={i} className={`flex flex-col-reverse px-5 py-4 ${i === 2 ? 'col-span-2 border-t border-white/8 sm:col-span-1 sm:border-t-0' : ''}`}>
          <dt className="mt-0.5 text-sm text-muted">{c.label}</dt>
          <dd className="font-display text-3xl font-semibold tracking-tight text-white">{c.value}</dd>
        </div>
      ))}
    </dl>
  );
}
