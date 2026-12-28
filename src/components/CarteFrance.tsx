import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import carte from '../lib/carte.json';
import { fmtInt } from '../lib/fr';

/** Un département : code, nom, permis autorisés depuis le début de l'année. */
export interface Dep {
  code: string;
  nom: string;
  permis: number;
}
type Point = { d: number; x: number; y: number };

const ROWS = carte.deps as unknown as [string, string, number, number[]][];
export const DEPS: Dep[] = ROWS.map(([code, nom, permis]) => ({ code, nom, permis }));
export const CARTE = { total: carte.total, edition: carte.edition, depuis: carte.depuis };
const MAX = Math.max(...DEPS.map((d) => d.permis));

/* Trame triangulaire, vue inclinée. Unités : l'écart entre deux points. */
const TILT = 0.56;
const RISE = 11; // hauteur de la plus haute colonne
const WIDTH = carte.cols + 3;
const HEIGHT = carte.rows * 0.866 * TILT + RISE + 3;
const POINTS: Point[] = ROWS.flatMap(([, , , cells], d) =>
  cells.map((c) => {
    const row = Math.floor(c / 100);
    return { d, x: (c % 100) + (row % 2 ? 0.5 : 0) + 1.5, y: row * 0.866 * TILT + RISE + 1 };
  }),
).sort((a, b) => a.y - b.y);
const LEVEL = DEPS.map((d) => (d.permis / MAX) ** 0.8);
const CENTER = DEPS.map((_, d) => {
  const p = POINTS.filter((q) => q.d === d);
  return { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: Math.min(...p.map((q) => q.y)) };
});

/** Du bleu nuit (peu de permis) au blanc bleuté (beaucoup). */
const STOPS = [
  [36, 66, 140],
  [47, 111, 255],
  [140, 190, 255],
  [236, 244, 255],
];
const COLOR = LEVEL.map((v) => {
  const t = Math.min(0.999, v) * 3;
  const i = Math.floor(t);
  return STOPS[i].map((c, k) => Math.round(c + (STOPS[i + 1][k] - c) * (t - i))).join(' ');
});

/**
 * Carte de France en relief : chaque département s'élève selon le nombre de permis autorisés.
 * Les mêmes chiffres sont donnés en texte à côté (liste des départements).
 */
export function CarteFrance({ active, onHover, onSelect, className = '' }: { active?: string | null; onHover?: (code: string | null) => void; onSelect?: (d: Dep) => void; className?: string }) {
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [over, setOver] = useState<number | null>(null);
  const [unit, setUnit] = useState(0); // taille d'un écart, en pixels
  const shown = over ?? (active ? DEPS.findIndex((d) => d.code === active) : -1);
  const target = useRef(-1);
  target.current = shown;
  const state = useRef({ start: 0, lift: DEPS.map(() => 0), raf: 0 });

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setUnit(e.contentRect.width / WIDTH));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g || !unit) return;
    const s = state.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(WIDTH * unit * dpr);
    c.height = Math.round(HEIGHT * unit * dpr);
    const k = unit * dpr;
    if (!s.start) s.start = performance.now();

    const frame = (now: number) => {
      const t = reduce ? 10 : (now - s.start) / 1000;
      let moving = t < 2.4;
      for (let d = 0; d < DEPS.length; d++) {
        const goal = d === target.current ? 1 : 0;
        const next = reduce ? goal : s.lift[d] + (goal - s.lift[d]) * 0.22;
        s.lift[d] = Math.abs(goal - next) < 0.01 ? goal : next;
        if (s.lift[d] !== goal) moving = true;
      }
      const dim = target.current >= 0 ? 0.42 : 1;
      g.clearRect(0, 0, c.width, c.height);
      for (const p of POINTS) {
        // les colonnes montent en vague, d'ouest en est
        const w = Math.min(1, Math.max(0, (t - p.x * 0.022) / 0.9));
        const grow = 1 - (1 - w) ** 3;
        const lift = s.lift[p.d];
        const h = (LEVEL[p.d] * (RISE - 1.5) * grow + lift * 1.4) * k;
        const x = p.x * k;
        const y = p.y * k;
        const a = dim + (1 - dim) * lift;
        const rgb = COLOR[p.d];
        g.fillStyle = `rgb(${rgb} / ${0.2 * a * grow})`;
        g.fillRect(x - 0.13 * k, y - h, 0.26 * k, h);
        g.fillStyle = lift > 0.5 ? '#fff' : `rgb(${rgb} / ${(0.35 + 0.65 * grow) * a})`;
        g.beginPath();
        g.arc(x, y - h, 0.29 * k, 0, 6.2832);
        g.fill();
      }
      s.raf = moving ? requestAnimationFrame(frame) : 0;
    };
    s.raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(s.raf);
  }, [unit, shown, reduce]);

  /** Département dont une colonne passe sous le pointeur. */
  const pick = (e: React.PointerEvent | React.MouseEvent): number | null => {
    const r = canvas.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / unit;
    const y = (e.clientY - r.top) / unit;
    let best: number | null = null;
    let min = 1.3;
    for (const p of POINTS) {
      const dist = Math.hypot(p.x - x, p.y - LEVEL[p.d] * (RISE - 1.5) - y);
      if (dist < min) [min, best] = [dist, p.d];
    }
    return best;
  };
  const hover = (d: number | null) => {
    if (d === over) return;
    setOver(d);
    onHover?.(d === null ? null : DEPS[d].code);
  };

  const c = shown >= 0 ? CENTER[shown] : null;
  return (
    <div ref={box} className={`relative ${className}`} style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Carte de France en relief : permis de construire créant des logements, par département, depuis janvier ${CARTE.depuis.slice(0, 4)}.`}
        className={`absolute inset-0 size-full ${onSelect && over !== null ? 'cursor-pointer' : ''}`}
        onPointerMove={(e) => hover(pick(e))}
        onPointerLeave={() => hover(null)}
        onClick={(e) => {
          const d = pick(e);
          hover(d);
          if (d !== null) onSelect?.(DEPS[d]);
        }}
      />
      {c && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-raised px-3 py-1.5 text-center whitespace-nowrap"
          style={{ left: `${Math.min(86, Math.max(14, (c.x / WIDTH) * 100))}%`, top: `${((c.y - LEVEL[shown] * (RISE - 1.5) - 2.4) / HEIGHT) * 100}%` }}
        >
          <span className="block text-sm font-medium text-white">{DEPS[shown].nom}</span>
          <span className="block text-xs text-muted tabular-nums">{fmtInt(DEPS[shown].permis)} permis</span>
        </div>
      )}
    </div>
  );
}

/** Classement des départements, relié à la carte. */
export function DepRanking({ count, active, onHover, onSelect }: { count: number; active: string | null; onHover: (code: string | null) => void; onSelect?: (d: Dep) => void }) {
  const top = [...DEPS].sort((a, b) => b.permis - a.permis).slice(0, count);
  return (
    <ol>
      {top.map((d) => {
        const row = (
          <>
            <span className="w-7 text-sm text-muted tabular-nums">{d.code}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-fg">{d.nom}</span>
            <span className="h-1 w-20 overflow-hidden rounded-full bg-white/8 sm:w-28" aria-hidden>
              <span className="block h-full rounded-full bg-action" style={{ width: `${(100 * d.permis) / MAX}%` }} />
            </span>
            <span className="w-12 text-right text-sm text-white tabular-nums">{fmtInt(d.permis)}</span>
          </>
        );
        const cls = `flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${active === d.code ? 'bg-accent/10' : ''}`;
        return (
          <li key={d.code} onPointerEnter={() => onHover(d.code)} onPointerLeave={() => onHover(null)}>
            {onSelect ? (
              <button type="button" onClick={() => onSelect(d)} onFocus={() => onHover(d.code)} onBlur={() => onHover(null)} className={`${cls} cursor-pointer`}>
                {row}
              </button>
            ) : (
              <div className={cls}>{row}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
