import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { fetchOfficial, OFFICIAL_TYPES, zoneLabel, type OfficialFile, type OfficialQuery, type OfficialTypeId } from '../lib/officiel';
import { exportResultsByDate } from '../lib/export';
import { fmtDate, fmtInt } from '../lib/fr';
import { isoToDateInt } from '../lib/normalize';
import type { Results } from '../lib/types';
import type { AnalyzeTabular } from './Chat';
import { Icon } from './Icon';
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
  const { can, need, openPricing } = usePlan();
  // une commune : Pro ; plusieurs communes ou un département : Max
  const feature: Feature = query.deps.length || query.communes.length > 1 ? 'depts' : 'fetch';
  const allowed = can(feature);

  const run = async () => {
    if (!allowed) return openPricing(FEATURE_TEXT[feature]);
    started.add(id);
    setState('running');
    setError(null);
    const ctrl = (abort.current = new AbortController());
    try {
      const files = await fetchOfficial(query, setStep, ctrl.signal);
      const out: { f: OfficialFile; results: Results }[] = [];
      for (const f of files) {
        setStep(`${f.type.label} : analyse sur votre appareil…`);
        const r = await analyzeTabular(f.file, () => {}, ctrl.signal);
        if (r.results) out.push({ f, results: r.results });
      }
      abort.current = null; // terminé : quitter la page n'annule plus rien
      setItems(out);
      setState('done');
    } catch (e) {
      if (abort.current !== ctrl) return; // une nouvelle récupération a pris le relais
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
    return () => {
      if (!abort.current) return;
      abort.current.abort();
      started.delete(id); // interrompue en quittant la page : pourra repartir au retour
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const types = query.types.map((t) => OFFICIAL_TYPES.find((x) => x.id === t)?.label).filter(Boolean).join(', ');
  const total = items.reduce((s, x) => s + x.results.code.length, 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-4 rounded-xl border border-white/10 bg-panel p-4"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5">
          <Quark active={state === 'running'} size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">Permis officiels — {zoneLabel(query)}</p>
          <p className="mt-0.5 text-xs text-muted">
            {types}
            {query.from ? ` · depuis le ${fmtDate(isoToDateInt(query.from))}` : ' · toutes dates (depuis 2013)'} · source : ministère (Sitadel)
          </p>

          {state === 'idle' && !allowed && <p className="mt-3 text-sm text-muted">{FEATURE_TEXT[feature]}</p>}
          {state === 'idle' && (
            <button type="button" onClick={run} className="mt-3 btn btn-primary btn-sm">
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
                      onClick={() => need('docs') && exportResultsByDate(results, f.file.name.replace(/\.csv$/, ''))}
                      className="btn btn-primary btn-sm"
                    >
                      <Icon name="download" /> {f.type.label} ({fmtInt(results.code.length)}) en Excel
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onOpenFiles(items.map((x) => x.f.file), query)}
                    className="btn btn-ghost btn-sm"
                  >
                    Ouvrir dans l'espace de travail
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">Aucun permis ne correspond à cette demande.</p>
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
    if (!communes.length && !deps.length) {
      setError('Indiquez d’abord une commune (code INSEE) ou un département dans les filtres.');
      return;
    }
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
    <div className="rounded-xl border border-white/8 bg-raised p-4">
      <h3 className="font-medium text-white">Récupérer les permis officiels</h3>
      <p className="mt-1 text-sm text-muted">
        Directement depuis la base Sitadel du ministère, pour la commune ou le département de vos filtres, à partir de la date « Du ».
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
              className="chip"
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
          className="btn btn-primary btn-sm"
        >
          {busy ? 'Récupération…' : 'Récupérer les permis officiels'}
          {!busy && !can(feature) && <PlanBadge plan={feature === 'depts' ? 'max' : 'pro'} />}
        </button>
        {busy && <span className="thinking-text text-xs">{step}</span>}
        {!busy && !communes.length && !deps.length && <span className="text-xs text-muted">Indiquez d'abord une commune ou un département dans les filtres.</span>}
      </div>
      {error && <p role="alert" className="alert mt-3">{error}</p>}
    </div>
  );
}
