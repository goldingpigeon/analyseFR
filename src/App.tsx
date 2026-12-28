import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Header } from './components/Header';
import { DropZone } from './components/DropZone';
import { FileCard, type FileEntry } from './components/FileCard';
import { defaultFilters, FiltersPanel, type FilterState } from './components/FiltersPanel';
import { AuthDialog, type AuthMode } from './components/AuthDialog';
import { AppShell, type Page } from './components/AppShell';
import { ChatPage } from './components/ChatPage';
import { LegalLinks } from './components/LegalPages';
import { Home } from './components/Home';
import { OfficialPanel } from './components/OfficialFetch';
import { Landing } from './components/Landing';
import { PricingModal } from './components/Pricing';
import { AdminModal } from './components/Admin';
import { SettingsModal } from './components/Settings';
import { PLANS, PlanProvider, type Plan } from './lib/plan';
import type { OfficialQuery } from './lib/officiel';
import { useChatState, type AnalyzeTabular } from './components/Chat';
import { statsForAI } from './lib/aiContext';
import { fileAsText } from './lib/ai';
import { fmtBytes } from './lib/fr';
import { authEnabled, firstName, signOut, takeAuthError, useSession } from './lib/auth';
import { Quark } from './components/Quark';
import { SearchProgress } from './components/SearchProgress';
import { Summary } from './components/Summary';
import { Icon } from './components/Icon';
import {
  computeGroups, ResultsTable, useGroupOrder, useListOrder,
  type Dir, type GroupKey, type ListKey, type View,
} from './components/ResultsTable';
import { exportGroups, exportList } from './lib/export';
import { fmtInt, plural } from './lib/fr';
import { isCommune, isDep, isoToDateInt, parseCodeList } from './lib/normalize';
import type { InspectResult, Mapping, Progress, Results, SearchFile, WorkerIn, WorkerOut } from './lib/types';

const SAMPLE_URL = `${import.meta.env.BASE_URL}exemple-permis.csv`;

let nextId = 1;

/* Formule choisie avant d'avoir un compte : retrouvée après l'inscription, même via Google ou un lien d'e-mail. */
const INTENT = 'formule-choisie';
function rememberPlan(p: Plan | null) {
  try {
    if (p && p !== 'free') localStorage.setItem(INTENT, JSON.stringify({ p, t: Date.now() }));
    else localStorage.removeItem(INTENT);
  } catch {
    /* navigation privée */
  }
}
function takePlan(): 'pro' | 'max' | null {
  try {
    const x = JSON.parse(localStorage.getItem(INTENT) ?? 'null');
    localStorage.removeItem(INTENT);
    return x && (x.p === 'pro' || x.p === 'max') && Date.now() - x.t < 86400000 ? x.p : null;
  } catch {
    return null;
  }
}

/* Retour de Stripe (?abonnement=…), lu une seule fois puis retiré de l'adresse. */
const stripeReturn = (() => {
  const r = new URLSearchParams(window.location.search).get('abonnement');
  if (r) window.history.replaceState(null, '', window.location.pathname);
  return r;
})();

/* Lien « Résilier votre contrat » (?compte=abonnement) : ouvre l'abonnement, après connexion si besoin. */
const accountLink = (() => {
  const yes = new URLSearchParams(window.location.search).get('compte') === 'abonnement';
  if (yes) window.history.replaceState(null, '', window.location.pathname);
  return yes;
})();

export default function App() {
  const workerRef = useRef<Worker | null>(null);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [notice, setNotice] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [runId, setRunId] = useState(0);
  const [view, setView] = useState<View>('list');
  const [details, setDetails] = useState(() => window.innerWidth >= 1024); // téléphone : code et date suffisent
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [page, setPage] = useState<'home' | 'chat'>('home'); // quand l'espace de travail n'est pas affiché
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('connexion');
  const { session, loading: sessionLoading, recovery, endRecovery } = useSession();
  const chat = useChatState(session?.user.id ?? null);
  // erreur éventuelle au retour de Google (lue une seule fois, au chargement)
  const [oauthError, setOauthError] = useState(() => (authEnabled ? takeAuthError() : null));
  // Abonnements : fenêtre des formules, administration, retour du paiement Stripe
  const [pricing, setPricing] = useState<{ open: boolean; reason?: string }>({ open: false });
  const [adminOpen, setAdminOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(accountLink);
  const [toast, setToast] = useState<string | null>(
    stripeReturn === 'succes'
      ? 'Merci ! Activation de votre abonnement…'
      : stripeReturn === 'modifie'
        ? 'Votre changement de formule est enregistré.'
        : stripeReturn === 'annule'
          ? 'Paiement annulé : aucun montant n’a été prélevé.'
          : null,
  );
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (oauthError) setAuthOpen(true); // erreur au retour de Google : on la montre dans la fenêtre de connexion
  }, [oauthError]);
  const userId = session?.user.id ?? null;
  /** Ouvre la connexion ou l'inscription ; `plan` = formule à proposer juste après. */
  const startAuth = (mode: AuthMode, plan: Plan | null = null) => {
    rememberPlan(plan);
    setAuthMode(mode);
    setAuthOpen(true);
  };
  useEffect(() => {
    if (!userId) return;
    const p = takePlan();
    if (p) setPricing({ open: true, reason: `Votre compte est prêt. Il ne reste plus qu’à confirmer la formule ${PLANS[p].name} ci-dessous.` });
  }, [userId]);
  useEffect(() => {
    if (accountLink && authEnabled && !sessionLoading && !session) setAuthOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionLoading]);
  const openPricing = (reason?: string) => setPricing({ open: true, reason });
  // Demandes du chat envoyées au même module de lecture que l'espace de travail
  const pendingInspect = useRef(new Map<string, { resolve: (r: InspectResult) => void; reject: (e: Error) => void }>());
  const pendingSearch = useRef(
    new Map<string, { resolve: (r: Results) => void; reject: (e: Error) => void; onProgress: (pct: number) => void }>(),
  );
  const [listSort, setListSort] = useState<{ key: ListKey; dir: Dir }>({ key: 'date', dir: 'desc' });
  const [groupSort, setGroupSort] = useState<{ key: GroupKey; dir: Dir }>({ key: 'latest', dir: 'desc' });
  const resultsRef = useRef<HTMLDivElement>(null);
  const filesRef = useRef(files);
  filesRef.current = files;

  /* ---------------- Worker */
  const send = (m: WorkerIn) => workerRef.current?.postMessage(m);

  useEffect(() => {
    const w = new Worker(new URL('./worker/parser.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = w;
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      const m = e.data;
      // Réponses destinées au chat
      if (m.type === 'inspected' && pendingInspect.current.has(m.id)) {
        pendingInspect.current.get(m.id)!.resolve(m);
        pendingInspect.current.delete(m.id);
        return;
      }
      if (m.type !== 'inspected' && m.reqId) {
        const p = pendingSearch.current.get(m.reqId);
        if (!p) return;
        if (m.type === 'progress') p.onProgress(Math.round((100 * m.bytesDone) / (m.bytesTotal || 1)));
        else {
          pendingSearch.current.delete(m.reqId);
          if (m.type === 'done') {
            const { type: _t, reqId: _r, ...res } = m;
            p.resolve(res);
          } else p.reject(new Error(m.type === 'error' ? m.message : 'Analyse arrêtée.'));
        }
        return;
      }
      switch (m.type) {
        case 'inspected':
          setFiles((fs) =>
            fs.map((f) => (f.id === m.id ? { ...f, status: m.error ? 'error' : 'ready', info: m, mapping: m.mapping } : f)),
          );
          break;
        case 'progress':
          setProgress(m);
          break;
        case 'done': {
          const { type: _t, reqId: _r, ...r } = m;
          setResults(r);
          setRunId((x) => x + 1);
          setRunning(false);
          setProgress(null);
          break;
        }
        case 'cancelled':
          setRunning(false);
          setProgress(null);
          setNotice('Recherche arrêtée.');
          break;
        case 'error':
          setRunning(false);
          setProgress(null);
          setNotice(m.message);
          break;
      }
    };
    w.onerror = () => {
      setRunning(false);
      const message = "Le module de lecture s'est arrêté de façon inattendue. Rechargez la page.";
      setNotice(message);
      // les demandes du chat en attente ne recevront plus de réponse
      for (const p of [...pendingInspect.current.values(), ...pendingSearch.current.values()]) p.reject(new Error(message));
      pendingInspect.current.clear();
      pendingSearch.current.clear();
    };
    return () => w.terminate();
  }, []);

  // Nouveaux résultats : on les amène à l'écran, une fois affichés
  useEffect(() => {
    if (runId) resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [runId]);

  /* ---------------- Fichiers */
  const addFiles = useCallback((list: File[], rejected: string[] = []) => {
    setNotice(rejected.length ? `Format non pris en charge : ${rejected.join(', ')} (CSV ou .xlsx uniquement).` : null);
    const known = new Set(filesRef.current.map((f) => `${f.file.name}|${f.file.size}`));
    const fresh: FileEntry[] = list
      .filter((file) => !known.has(`${file.name}|${file.size}`))
      .map((file) => ({ id: `f${nextId++}`, file, status: 'inspecting', mapping: {} }));
    if (!fresh.length) return;
    fresh.forEach((e) => send({ type: 'inspect', id: e.id, file: e.file }));
    setFiles((fs) => [...fs, ...fresh]);
  }, []);

  const loadSample = async () => {
    try {
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      addFiles([new File([blob], 'exemple-permis-logements.csv', { type: 'text/csv' })]);
    } catch {
      setNotice("Impossible de charger le fichier d'exemple.");
    }
  };

  const ready = files.filter((f) => f.status === 'ready' && f.mapping.commune != null && f.mapping.date != null);
  const needsColumns = files.some((f) => f.status === 'ready' && (f.mapping.commune == null || f.mapping.date == null));
  const inspecting = files.some((f) => f.status === 'inspecting');

  /* ---------------- Recherche */
  // Fichiers officiels récupérés : lancer la recherche dès que leurs colonnes sont lues
  const [autoLaunch, setAutoLaunch] = useState(false);
  const openFiles = (list: File[], q?: OfficialQuery) => {
    // depuis le chat : l'espace de travail reprend les filtres de la demande
    if (q) setFilters({ from: q.from ?? '', to: '', communes: q.communes.join(', '), deps: q.deps.join(', '), preset: null });
    addFiles(list);
    setShowWorkspace(true);
    setAutoLaunch(true);
  };

  const launch = () => {
    if (running || !ready.length || inspecting) return;
    setFilterError(null);
    setNotice(null);
    const from = isoToDateInt(filters.from);
    const to = isoToDateInt(filters.to);
    if (from && to && from > to) {
      setFilterError('La date de début doit précéder la date de fin.');
      return;
    }
    const communes = parseCodeList(filters.communes, 'commune');
    const bad = communes.filter((c) => !isCommune(c));
    if (bad.length) {
      setFilterError(`Code commune invalide : ${bad.join(', ')} (5 caractères, ex. 12145).`);
      return;
    }
    const deps = parseCodeList(filters.deps, 'dep');
    const badDeps = deps.filter((d) => !isDep(d));
    if (badDeps.length) {
      setFilterError(`Département invalide : ${badDeps.join(', ')} (numéro attendu, ex. 12, 2A ou 971).`);
      return;
    }
    const payload: SearchFile[] = ready.map((f) => ({
      file: f.file,
      format: f.info!.format,
      mapping: f.mapping,
      encoding: f.info!.encoding,
      delimiter: f.info!.delimiter,
      label: f.info!.kind !== 'Autre' ? f.info!.kind : f.file.name,
    }));
    setRunning(true);
    setProgress({ bytesDone: 0, bytesTotal: payload.reduce((s, f) => s + f.file.size, 0), scanned: 0, matched: 0, fileIndex: 0 });
    send({ type: 'search', files: payload, filters: { from, to, communes, deps } });
  };

  /* ---------------- Résultats */
  const empty: Results = useMemo(
    () => ({ code: [], date: new Int32Array(), file: new Uint16Array(), num: [], dem: [], siren: [], lgt: new Float64Array(), surf: new Float64Array(), labels: [], scanned: 0, matched: 0, truncated: false, ms: 0 }),
    [],
  );
  const r = results || empty;
  const listOrder = useListOrder(r, listSort.key, listSort.dir);
  const groups = useMemo(() => computeGroups(r), [r]);
  const groupOrder = useGroupOrder(groups, groupSort.key, groupSort.dir);
  const latest = useMemo(() => {
    let m = 0;
    for (let i = 0; i < r.date.length; i++) if (r.date[i] > m) m = r.date[i];
    return m;
  }, [r]);

  const toggleSort = <K extends string>(cur: { key: K; dir: Dir }, key: K, numericFirstDesc: boolean) =>
    cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' as Dir } : { key, dir: (numericFirstDesc ? 'desc' : 'asc') as Dir };

  const doExport = async () => {
    const tag = [filters.from, filters.to].filter(Boolean).join('_au_') || 'toutes-dates';
    setExporting(true);
    try {
      if (view === 'list') await exportList(r, listOrder, `permis_${tag}`);
      else await exportGroups(groups.codes, groups.counts, groups.latest, groupOrder, `permis_par_commune_${tag}`);
    } catch (e) {
      console.error(e);
      setToast('Le fichier Excel n’a pas pu être créé.');
    } finally {
      setExporting(false);
    }
  };

  const [exporting, setExporting] = useState(false);
  const runningName = progress && ready[progress.fileIndex] ? ready[progress.fileIndex].file.name : '';

  /** Analyse locale d'un fichier de permis pour l'assistant : seuls des totaux en sortent. */
  const analyzeTabular: AnalyzeTabular = async (file, onProgress, signal) => {
    signal?.throwIfAborted();
    const id = `ai-i${nextId++}`;
    const info = await new Promise<InspectResult>((resolve, reject) => {
      pendingInspect.current.set(id, { resolve, reject });
      send({ type: 'inspect', id, file });
    });
    if (info.error) return { text: `Fichier « ${file.name} » : illisible (${info.error}).`, note: info.error };
    const m = info.mapping;
    if (m.commune == null || m.date == null) {
      if (info.format === 'csv') {
        const p = await fileAsText(file);
        return { text: p.parts.map((x) => ('text' in x ? x.text : '')).join('\n'), note: p.note };
      }
      const preview = [info.headers, ...info.sample].map((r) => r.join(' ; ')).join('\n');
      return {
        text: `Fichier Excel « ${file.name} » (${fmtBytes(file.size)}), qui n'est pas une liste de permis reconnue. Colonnes et premières lignes :\n${preview}`,
        note: `« ${file.name} » : seules les premières lignes sont envoyées à l'assistant.`,
      };
    }
    const reqId = `ai-s${nextId++}`;
    const r = await new Promise<Results>((resolve, reject) => {
      signal?.throwIfAborted();
      pendingSearch.current.set(reqId, { resolve, reject, onProgress });
      signal?.addEventListener('abort', () => {
        if (!pendingSearch.current.delete(reqId)) return;
        send({ type: 'cancel', reqId });
        reject(signal.reason);
      });
      send({
        type: 'search',
        reqId,
        files: [{ file, format: info.format, mapping: m, encoding: info.encoding, delimiter: info.delimiter, label: info.kind !== 'Autre' ? info.kind : file.name }],
        filters: { from: 0, to: 0, communes: [], deps: [] },
      });
    });
    return { text: statsForAI(r, `Fichier « ${file.name} » (${info.kind}, ${fmtBytes(file.size)}) : toutes dates, toutes communes.`), results: r };
  };

  const workspaceContext = useMemo(
    () =>
      results
        ? statsForAI(
            results,
            `Recherche de l'espace de travail (du ${filters.from || 'début'} au ${filters.to || "aujourd'hui"} ; communes : ${filters.communes || 'toutes'} ; départements : ${filters.deps || 'tous'}).`,
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results],
  );

  useEffect(() => {
    if (!autoLaunch || running) return;
    if (files.length && !inspecting) {
      setAutoLaunch(false); // même si aucun fichier n'est lisible : sinon un ajout ultérieur lancerait une recherche
      launch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLaunch, files, inspecting, running]);

  const authDialog = (
    <AuthDialog
      open={authOpen || recovery}
      mode={recovery ? 'nouveau' : authMode}
      initialError={oauthError}
      onClose={() => {
        setAuthOpen(false);
        setOauthError(null);
      }}
      onDone={() => {
        setAuthOpen(false);
        setOauthError(null);
        endRecovery();
      }}
    />
  );

  /** Cadre commun : animations, formule de l'utilisateur, fenêtres Abonnement / Admin, message de confirmation. */
  const shell = (node: React.ReactNode) => (
    <MotionConfig reducedMotion="user">
      <PlanProvider
        userId={userId}
        onOpenPricing={openPricing}
        checkoutDone={stripeReturn === 'succes'}
        onCheckoutSettled={(p) =>
          setToast(p ? `Merci ! Votre formule ${PLANS[p].name} est active.` : 'Paiement reçu. L’activation prend plus de temps que prévu : rechargez la page dans quelques minutes.')
        }
      >
        {node}
        <PricingModal
          open={pricing.open}
          reason={pricing.reason}
          onClose={() => setPricing({ open: false })}
          signedIn={!!session}
          onNeedAccount={(p) => {
            setPricing({ open: false });
            startAuth('inscription', p);
          }}
        />
        <AdminModal open={adminOpen} onClose={() => setAdminOpen(false)} />
        <AnimatePresence>
          {toast && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="fixed inset-x-4 bottom-5 z-50 mx-auto max-w-md rounded-xl border border-white/15 bg-raised px-5 py-3.5 text-center text-sm text-white shadow-2xl"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </PlanProvider>
    </MotionConfig>
  );

  // Vérification de la session en cours : petit écran d'attente (évite d'afficher la connexion par erreur)
  if (authEnabled && sessionLoading) {
    return (
      <div className="grid min-h-dvh place-items-center" role="status" aria-label="Chargement">
        <Quark active size={40} />
      </div>
    );
  }

  // Visiteur non connecté : page d'accueil animée (connexion dans une fenêtre)
  if (!showWorkspace && !session && authEnabled) {
    return shell(
      <>
        <Landing
          onSignIn={() => startAuth('connexion')}
          onSignUp={(plan) => startAuth('inscription', plan)}
          onWorkspace={() => setShowWorkspace(true)}
        />
        {authDialog}
      </>,
    );
  }

  const hint = !files.length
    ? 'Ajoutez un fichier ou récupérez des permis officiels.'
    : inspecting
      ? 'Lecture des colonnes…'
      : needsColumns && !ready.length
        ? 'Choisissez d’abord les colonnes commune et date de vos fichiers.'
        : `${plural(ready.length, 'fichier prêt', 'fichiers prêts')}${needsColumns ? ' (ceux sans colonnes reconnues seront ignorés)' : ''}`;

  const workspace = (
      <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-5 px-4 py-6 sm:px-6">
      <h1 className="title text-2xl sm:text-3xl">Espace de travail</h1>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_25rem]">
          {/* 1. Fichiers */}
          <section aria-labelledby="t-files" className="card flex min-w-0 flex-col gap-4 p-5">
            <h2 id="t-files" className="font-display text-lg font-medium text-white">Fichiers de permis</h2>
            <DropZone onFiles={addFiles} onSample={loadSample} compact={files.length > 0} />
            {notice && <p role="alert" className="alert">{notice}</p>}
            {files.length > 0 && (
              <ul className="grid gap-3">
                <AnimatePresence mode="popLayout">
                  {files.map((f, i) => (
                    <FileCard
                      key={f.id}
                      entry={f}
                      index={i}
                      onRemove={() => setFiles((fs) => fs.filter((x) => x.id !== f.id))}
                      onMapping={(m: Mapping) => setFiles((fs) => fs.map((x) => (x.id === f.id ? { ...x, mapping: m } : x)))}
                    />
                  ))}
                </AnimatePresence>
              </ul>
            )}
            <OfficialPanel
              communes={parseCodeList(filters.communes, 'commune').filter(isCommune)}
              deps={parseCodeList(filters.deps, 'dep').filter(isDep)}
              from={filters.from}
              onFiles={openFiles}
            />
          </section>

          {/* 2. Filtres */}
          <section aria-label="Filtres">
            <FiltersPanel value={filters} onChange={setFilters} onSubmit={launch} error={filterError}>
              <div>
                <button type="submit" className="btn btn-primary min-h-11 w-full text-base" disabled={running || !ready.length || inspecting}>
                  <Icon name="search" /> Lancer la recherche
                </button>
                <p className="mt-2 text-center text-xs text-muted">{hint}</p>
              </div>
            </FiltersPanel>
          </section>
        </div>

        {/* 3. Progression */}
        {running && progress && <SearchProgress p={progress} fileName={runningName} onCancel={() => send({ type: 'cancel' })} />}

        {/* 4. Résultats */}
        {results && !running && (
          <section ref={resultsRef} key={runId} className="flex scroll-mt-20 flex-col gap-4" aria-label="Résultats">
            <Summary total={r.code.length} communes={groups.codes.length} latest={latest} />
            {r.truncated && (
              <p className="note">
                {fmtInt(r.matched)} permis correspondent : seuls les {fmtInt(r.code.length)} premiers sont affichés. Affinez la
                période ou ajoutez un filtre commune / département.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="segmented" role="tablist" aria-label="Affichage des résultats">
                {(['list', 'group'] as View[]).map((v) => (
                  <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>
                    {v === 'list' ? 'Liste des permis' : 'Par commune'}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {view === 'list' && (
                  <button type="button" className="btn btn-quiet" onClick={() => setDetails((d) => !d)} aria-expanded={details}>
                    <Icon name={details ? 'minus' : 'plus'} /> {details ? 'Moins de colonnes' : 'Toutes les colonnes'}
                  </button>
                )}
                <button type="button" className="btn btn-primary" disabled={!r.code.length || exporting} onClick={doExport}>
                  <Icon name="download" /> {exporting ? 'Création du fichier…' : 'Exporter pour Excel'}
                </button>
              </div>
            </div>

            <ResultsTable
              results={r}
              view={view}
              details={details}
              listSort={listSort}
              onListSort={(k) => setListSort((c) => toggleSort(c, k, k === 'date' || k === 'lgt' || k === 'surf'))}
              groupSort={groupSort}
              onGroupSort={(k) => setGroupSort((c) => toggleSort(c, k, k !== 'code'))}
              listOrder={listOrder}
              groups={groups}
              groupOrder={groupOrder}
              freshKey={runId}
            />
            <p className="text-center text-xs text-muted">
              {plural(r.scanned, 'ligne parcourue', 'lignes parcourues')}{' '}
              {r.ms < 1000 ? "en moins d'une seconde" : `en ${(r.ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`}
            </p>
          </section>
        )}
      </main>
  );

  if (session) {
    const closeSettings = () => setSettingsOpen(false);
    const go = (p: Page) => {
      setShowWorkspace(p === 'workspace');
      if (p !== 'workspace') setPage(p);
      window.scrollTo(0, 0);
    };
    return shell(
      <>
        <AppShell
          page={showWorkspace ? 'workspace' : page}
          busy={chat.busy}
          onNavigate={go}
          account={{
            prenom: firstName(session),
            email: session.user.email ?? '',
            onOpenSettings: () => setSettingsOpen(true),
            onOpenPricing: () => openPricing(),
            onOpenAdmin: () => setAdminOpen(true),
            onSignOut: async () => {
              await signOut();
              go('home');
            },
          }}
        >
          {showWorkspace ? (
            workspace
          ) : page === 'home' ? (
            <Home
              prenom={firstName(session)}
              chat={chat}
              onChat={() => go('chat')}
              onWorkspace={() => go('workspace')}
              onSample={() => {
                loadSample();
                go('workspace');
              }}
            />
          ) : (
            <ChatPage chat={chat} analyzeTabular={analyzeTabular} workspaceContext={workspaceContext} onOpenFiles={openFiles} />
          )}
        </AppShell>
        <SettingsModal
          open={settingsOpen}
          session={session}
          initialTab={accountLink ? 'abonnement' : 'general'}
          onClose={closeSettings}
          onOpenPricing={() => {
            closeSettings();
            openPricing();
          }}
          onSignedOut={() => {
            closeSettings();
            go('home');
          }}
          onConversationsCleared={() => {
            chat.stop();
            chat.startNew();
            chat.refresh();
          }}
        />
        {authDialog}
      </>,
    );
  }

  return shell(
    <>
      <Header onHome={authEnabled ? () => setShowWorkspace(false) : undefined} onSignIn={authEnabled ? () => startAuth('connexion') : undefined} />
      {workspace}
      <footer className="flex flex-col items-center gap-3 px-4 py-6 text-xs text-muted">
        <LegalLinks className="justify-center" />
        <span>tamim k. · 2026</span>
      </footer>
      {authDialog}
    </>,
  );
}
