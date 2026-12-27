import type { Progress } from '../lib/types';
import { fmtBytes, fmtInt } from '../lib/fr';

/** Avancement d'une recherche : largeur en transform (GPU), reflet discret. */
export function SearchProgress({ p, fileName, onCancel }: { p: Progress; fileName: string; onCancel: () => void }) {
  const ratio = p.bytesTotal ? Math.min(1, p.bytesDone / p.bytesTotal) : 0;
  return (
    <div className="card p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-medium text-white">Recherche en cours</h2>
        <span className="text-lg font-semibold tabular-nums text-white">{Math.round(ratio * 100)} %</span>
      </div>
      <div
        role="progressbar"
        aria-label="Avancement de la recherche"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
        className="relative mt-3 h-2 overflow-hidden rounded-full bg-white/10"
      >
        <div className="absolute inset-0 origin-left overflow-hidden bg-accent transition-transform duration-200 ease-out" style={{ transform: `scaleX(${ratio})` }}>
          <div className="progress-shimmer absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <p className="min-w-0 truncate tabular-nums">
          {fmtInt(p.scanned)} lignes lues · <span className="text-fg">{fmtInt(p.matched)} permis trouvés</span> · {fmtBytes(p.bytesDone)} sur {fmtBytes(p.bytesTotal)}
          {fileName && ` · ${fileName}`}
        </p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          Arrêter
        </button>
      </div>
    </div>
  );
}
