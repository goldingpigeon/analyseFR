import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { fetchOfficial, OFFICIAL_TYPES, zoneLabel, type OfficialFile, type OfficialQuery, type OfficialTypeId } from '../lib/officiel';
import { exportResultsByDate } from '../lib/export';
import { fmtDate, fmtInt } from '../lib/fr';
import { isoToDateInt } from '../lib/normalize';
import type { Results } from '../lib/types';
import type { AnalyzeTabular } from './Chat';
import { Quark } from './Quark';
import { PlanBadge } from './Pricing';
import { FEATURE_TEXT, usePlan, type Feature } from '../lib/plan';

/** Récupérations déjà lancées (évite de relancer quand la carte réapparaît). */
const started = new Set<string>();

/**
 * Carte affichée sous une réponse de l'assistant : récupère les permis officiels,
 * les analyse sur l'appareil et propose les fichiers Excel.
 */
export function OfficialFetchCard({
  id,
  query,
  autoStart,
  analyzeTabular,
  onOpenFiles,
}: {
  id: string;
  query: OfficialQuery;
  autoStart: boolean;
  analyzeTabular: AnalyzeTabular;
  onOpenFiles: (files: File[], query?: OfficialQuery) => void;
}) {
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [step, setStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<{ f: OfficialFile; results: Results }[]>([]);
  const abort = useRef<AbortController | null>(null);
  const { can, openPricing } = usePlan();
  // une commune : Pro ; plusieurs communes ou un département : Max
  const feature: Feature = query.deps.length || query.communes.length > 1 ? 'depts' : 'fetch';
  const allowed = can(feature);

  const run = async () => {
    if (!allowed) return openPricing(FEATURE_TEXT[feature]);
    started.add(id);
    setState('running');
    setError(null);
    abort.current = new AbortController();
    try {
      const files = await fetchOfficial(query, setStep, abort.current.signal);
      const out: { f: OfficialFile; results: Results }[] = [];
      for (const f of files) {
        setStep(`${f.type.label} : analyse sur votre appareil…`);
        const r = await analyzeTabular(f.file, () => {});
        if (r.results) out.push({ f, results: r.results });
      }
      setItems(out);
      setState('done');
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        setState('idle');
        return;
      }
      setError((e as Error).message);
      setState('error');
    }
  };

  useEffect(() => {
    if (autoStart && allowed && !started.has(id)) run();
    return () => abort.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const types = query.types.map((t) => OFFICIAL_TYPES.find((x) => x.id === t)?.label).filter(Boolean).join(', ');
  const total = items.reduce((s, x) => s + x.results.code.length, 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-4 rounded-2xl border border-white/15 bg-white/[0.03] p-4"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5">
          <Quark active={state === 'running'} size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">Permis officiels — {zoneLabel(query)}</p>
          <p className="mt-0.5 text-xs text-mist">
            {types}
            {query.from ? ` · depuis le ${fmtDate(isoToDateInt(query.from))}` : ' · toutes dates (depuis 2013)'} · source : ministère (Sitadel)
          </p>

          {state === 'idle' && !allowed && <p className="mt-3 text-sm text-mist">{FEATURE_TEXT[feature]}</p>}
          {state === 'idle' && (
            <button type="button" onClick={run} className="mt-3 rounded-full bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-white/85">
              {allowed ? 'Récupérer les permis' : 'Voir les formules'}
              {!allowed && <PlanBadge plan={feature === 'depts' ? 'max' : 'pro'} />}
            </button>
          )}
          {state === 'running' && <p className="thinking-text mt-3 text-sm">{step || 'Connexion à la base officielle…'}</p>}
          {state === 'error' && (
            <div className="mt-3">
              <p role="alert" className="text-sm text-red-200">{error}</p>
              <button type="button" onClick={run} className="mt-2 text-xs text-white underline decoration-white/30 underline-offset-4">
                Réessayer
              </button>
            </div>
          )}
          {state === 'done' &&
            (items.length ? (
              <div className="mt-3 flex flex-col gap-2">
                <p className="text-sm text-white">
                  {fmtInt(total)} permis récupérés et analysés sur votre appareil.
                </p>
                <div className="flex flex-wrap gap-2">
                  {items.map(({ f, results }) => (
                    <button
                      key={f.type.id}
                      type="button"
                      onClick={() => exportResultsByDate(results, f.file.name)}
                      className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-white/85"
                    >
                      ⬇ {f.type.label} ({fmtInt(results.code.length)}) en Excel
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onOpenFiles(items.map((x) => x.f.file), query)}
                    className="rounded-full border border-white/25 px-4 py-2 text-sm text-white transition hover:border-white/50 hover:bg-white/10"
                  >
                    Ouvrir dans l'espace de travail ↗
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-mist">Aucun permis ne correspond à cette demande.</p>
            ))}
        </div>
      </div>
    </motion.div>
  );
}

/** Panneau de l'espace de travail : récupérer les permis officiels avec les filtres en cours. */
export function OfficialPanel({
  communes,
  deps,
  from,
  onFiles,
}: {
  communes: string[];
  deps: string[];
  from: string;
  onFiles: (files: File[]) => void;
}) {
  const [types, setTypes] = useState<OfficialTypeId[]>(['locaux', 'logements']);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { need, can } = usePlan();
  const feature: Feature = deps.length || communes.length > 1 ? 'depts' : 'fetch';
  const go = async () => {
    setError(null);
    if (!need(feature)) return;
    if (!types.length) {
      setError('Choisissez au moins un type de fichier.');
      return;
    }
    setBusy(true);
    try {
      const files = await fetchOfficial({ communes, deps, from: from || undefined, types }, setStep);
      if (!files.length) setError('Aucun permis ne correspond à ces filtres.');
      else onFiles(files.map((f) => f.file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setStep('');
    }
  };

  return (
    <div className="card p-4 sm:p-5">
      <p className="font-display text-base font-medium text-white">Ou récupérez directement les permis officiels</p>
      <p className="mt-1 text-xs text-mist">
        Sans téléchargement manuel : seuls les permis de la commune ou du département indiqués dans les filtres
        (et depuis la date « Du ») sont récupérés auprès du ministère.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {OFFICIAL_TYPES.map((t) => {
          const on = types.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              onClick={() => setTypes((ts) => (on ? ts.filter((x) => x !== t.id) : [...ts, t.id]))}
              className={`rounded-full border px-3 py-1.5 text-xs transition ${on ? 'border-white bg-white text-black' : 'border-white/20 text-mist hover:text-white'}`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={go}
          disabled={busy}
          className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-white/85 disabled:opacity-50"
        >
          {busy ? 'Récupération…' : 'Récupérer les permis officiels'}
          {!busy && !can(feature) && <PlanBadge plan={feature === 'depts' ? 'max' : 'pro'} />}
        </button>
        {busy && <span className="thinking-text text-xs">{step}</span>}
        {!busy && !communes.length && !deps.length && <span className="text-xs text-mist">Indiquez d'abord une commune ou un département ci-dessous.</span>}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-200">{error}</p>}
    </div>
  );
}
