import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { askAssistant, isTabular, prepareFile, type ApiMsg, type Part } from '../lib/ai';
import { fmtBytes } from '../lib/fr';
import { deleteConversation, HistoryError, listConversations, loadConversation, renameConversation, saveConversation, type ConvSummary } from '../lib/history';
import { Quark } from './Quark';
import { PlanBadge } from './Pricing';
import { PLANS, usePlan } from '../lib/plan';
import { usePrefs } from '../lib/prefs';
import { OfficialFetchCard } from './OfficialFetch';
import { parseAction, stripAction, type OfficialQuery } from '../lib/officiel';
import { exportResultsByDate, exportRows } from '../lib/export';
import type { Results } from '../lib/types';
import { fmtInt } from '../lib/fr';

/* ------------------------------------------------------------ État de la conversation */

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  files?: { name: string; size: number }[];
  notes?: string[];
  parts?: Part[]; // ce qui a réellement été envoyé (messages utilisateur)
  status?: 'thinking' | 'streaming' | 'done' | 'error' | 'stopped';
  phase?: string;
  /** Réponse reçue pendant cette session : affichée avec l'effet machine à écrire. */
  animate?: boolean;
  /** Limite de messages du jour atteinte (bouton « Voir les formules »). */
  limit?: boolean;
  /** Permis analysés pendant cette session, téléchargeables en Excel (non enregistrés dans l'historique). */
  downloads?: { label: string; results: Results }[];
}

/**
 * Conversation en cours + historique enregistré dans Supabase.
 * Conservé dans App pour survivre aux allers-retours avec l'espace de travail.
 */
export function useChatState(userId: string | null) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<ConvSummary[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyMissing, setHistoryMissing] = useState(false);
  /** Incrémenté à chaque nouvelle conversation (nouveau message d'accueil). */
  const [epoch, setEpoch] = useState(0);
  const lastContext = useRef<string | null>(null);
  const convIdRef = useRef<string | null>(null);
  convIdRef.current = convId;

  const onError = (e: unknown) => {
    setHistoryError((e as Error).message);
    setHistoryMissing(e instanceof HistoryError && e.missing);
  };

  const refresh = useCallback(async () => {
    setListLoading(true);
    try {
      setList(await listConversations());
      setHistoryError(null);
      setHistoryMissing(false);
    } catch (e) {
      onError(e);
    } finally {
      setListLoading(false);
    }
  }, []);

  const startNew = useCallback(() => {
    setMessages([]);
    setConvId(null);
    convIdRef.current = null;
    lastContext.current = null;
    setEpoch((e) => e + 1);
  }, []);

  // Changement d'utilisateur : on repart de zéro et on charge son historique.
  useEffect(() => {
    startNew();
    setList([]);
    if (userId) refresh();
  }, [userId, refresh, startNew]);

  const open = useCallback(async (id: string) => {
    try {
      const ms = await loadConversation(id);
      setMessages(ms);
      setConvId(id);
      convIdRef.current = id;
      lastContext.current = null;
    } catch (e) {
      onError(e);
    }
  }, []);

  const remove = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id);
        setList((l) => l.filter((c) => c.id !== id));
        if (convIdRef.current === id) startNew();
      } catch (e) {
        onError(e);
      }
    },
    [startNew],
  );

  /** Enregistre la conversation après chaque réponse. */
  const rename = useCallback(async (id: string, title: string) => {
    const t = title.replace(/\s+/g, ' ').trim();
    if (!t) return;
    setList((l) => l.map((c) => (c.id === id ? { ...c, title: t } : c))); // affichage immédiat
    try {
      await renameConversation(id, t);
    } catch (e) {
      onError(e);
      refresh();
    }
  }, [refresh]);

  const persist = useCallback(
    async (ms: ChatMsg[]) => {
      if (!userId || !ms.length) return;
      try {
        const id = await saveConversation(convIdRef.current, ms);
        if (!convIdRef.current) {
          convIdRef.current = id;
          setConvId(id);
        }
        refresh();
      } catch (e) {
        onError(e);
      }
    },
    [userId, refresh],
  );

  return {
    messages, setMessages, lastContext, convId, busy, setBusy, epoch,
    list, listLoading, historyError, historyMissing, refresh, startNew, open, remove, rename, persist,
  };
}
export type ChatState = ReturnType<typeof useChatState>;

export type AnalyzeTabular = (file: File, onProgress: (pct: number) => void) => Promise<{ text: string; note?: string; results?: Results }>;

let seq = 0;
const uid = () => `m${Date.now().toString(36)}${seq++}`;

/* ------------------------------------------------------------ Panneau */

export function ChatPanel({
  chat,
  analyzeTabular,
  workspaceContext,
  onOpenFiles,
}: {
  chat: ChatState;
  analyzeTabular: AnalyzeTabular;
  workspaceContext: string | null;
  /** Ouvre des fichiers (permis officiels récupérés) dans l'espace de travail. */
  onOpenFiles: (files: File[], query?: OfficialQuery) => void;
}) {
  const { messages, setMessages, lastContext, busy, setBusy, persist } = chat;
  const { refresh: refreshPlan } = usePlan();
  const prefs = usePrefs();
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const depth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const abort = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const patch = useCallback(
    (id: string, p: Partial<ChatMsg> | ((m: ChatMsg) => Partial<ChatMsg>)) =>
      setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, ...(typeof p === 'function' ? p(m) : p) } : m))),
    [setMessages],
  );

  // Défilement automatique (comme dans Claude) : à chaque envoi on descend en bas, puis on suit
  // la réponse pendant qu'elle s'écrit — sauf si l'utilisateur remonte lui-même pour relire.
  const follow = useRef(true);
  const toBottom = (smooth = false) =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });

  useEffect(() => {
    const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120;
    const up = () => (follow.current = false);
    const onWheel = (e: WheelEvent) => e.deltaY < 0 && up();
    const onKey = (e: KeyboardEvent) => ['ArrowUp', 'PageUp', 'Home'].includes(e.key) && up();
    let touchY = 0;
    const onTouchStart = (e: TouchEvent) => (touchY = e.touches[0]?.clientY ?? 0);
    const onTouchMove = (e: TouchEvent) => (e.touches[0]?.clientY ?? 0) > touchY + 8 && up();
    const onScroll = () => atBottom() && (follow.current = true); // revenu en bas : on suit de nouveau
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // nouveau message (envoi, réponse, conversation ouverte) : on descend
  useEffect(() => {
    follow.current = true;
    requestAnimationFrame(() => toBottom(true));
  }, [messages.length]);

  // le texte grandit (flux, machine à écrire, carte, tableau) : on suit si l'utilisateur n'est pas remonté
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => follow.current && toBottom());
    ro.observe(el);
    return () => ro.disconnect();
  }, [messages.length > 0]);

  // hauteur automatique du champ
  useEffect(() => {
    const t = textarea.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.min(t.scrollHeight, 220)}px`;
  }, [draft]);

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    // Copie immédiate : la liste du navigateur est vidée juste après (input.value = '').
    const picked = Array.from(list);
    setFiles((fs) => {
      const known = new Set(fs.map((f) => f.name + f.size));
      return [...fs, ...picked.filter((f) => !known.has(f.name + f.size))];
    });
  };

  /** Historique au format Gemini (alternance utilisateur / modèle), terminé par le nouveau message. */
  const buildHistory = (previous: ChatMsg[], parts: Part[]): ApiMsg[] => {
    const history: ApiMsg[] = [];
    for (const m of previous) {
      if (m.role === 'user') history.push({ role: 'user', parts: m.parts ?? [{ text: m.text }] });
      else if (m.status === 'done' && m.text) history.push({ role: 'model', parts: [{ text: m.text }] });
    }
    history.push({ role: 'user', parts });
    for (let i = history.length - 1; i > 0; i--) {
      if (history[i].role === history[i - 1].role) {
        history[i - 1] = { role: history[i].role, parts: [...history[i - 1].parts, ...history[i].parts] };
        history.splice(i, 1);
      }
    }
    return history;
  };

  /** Envoie l'historique et affiche la réponse au fil de l'eau dans le message botId. */
  const streamAnswer = async (botId: string, history: ApiMsg[]) => {
    patch(botId, { phase: 'Réflexion…' });
    abort.current = new AbortController();
    await askAssistant(history, (delta) => patch(botId, (m) => ({ text: m.text + delta, status: 'streaming' })), abort.current.signal);
    patch(botId, (m) => ({ status: 'done', text: m.text || "_(L'assistant n'a rien répondu.)_" }));
  };

  /** Régénère une réponse : la remplace par une nouvelle, à partir du même message. */
  const regenerate = async (oldBotId: string) => {
    if (busy) return;
    const ms = messagesRef.current;
    const idx = ms.findIndex((m) => m.id === oldBotId);
    const user = ms[idx - 1];
    if (idx < 1 || user?.role !== 'user') return;
    const botId = uid();
    setBusy(true);
    setMessages([...ms.slice(0, idx), { id: botId, role: 'assistant', text: '', status: 'thinking', phase: 'Réflexion…', animate: true }]);
    try {
      await streamAnswer(botId, buildHistory(ms.slice(0, idx - 1), user.parts ?? [{ text: user.text }]));
    } catch (e) {
      if ((e as Error).name === 'AbortError') patch(botId, (m) => ({ status: 'stopped', text: m.text }));
      else patch(botId, { status: 'error', text: (e as Error).message, limit: (e as { code?: string }).code === 'limit' });
    } finally {
      abort.current = null;
      setBusy(false);
      setTimeout(() => persist(messagesRef.current), 0);
      refreshPlan(); // compteur de messages du jour
    }
  };

  const send = async () => {
    const question = draft.trim();
    if ((!question && !files.length) || busy) return;
    const attached = files;
    const userId = uid();
    const botId = uid();
    setDraft('');
    setFiles([]);
    setBusy(true);
    setMessages((ms) => [
      ...ms,
      { id: userId, role: 'user', text: question, files: attached.map((f) => ({ name: f.name, size: f.size })) },
      { id: botId, role: 'assistant', text: '', status: 'thinking', phase: attached.length ? 'Lecture des fichiers…' : 'Réflexion…', animate: true },
    ]);

    try {
      // 1. Préparer les pièces jointes
      const parts: Part[] = [];
      const notes: string[] = [];
      const downloads: NonNullable<ChatMsg['downloads']> = [];
      if (workspaceContext && workspaceContext !== lastContext.current) {
        parts.push({ text: `Contexte — résultats actuellement affichés dans l'espace de travail :\n${workspaceContext}` });
        lastContext.current = workspaceContext;
      }
      for (const f of attached) {
        if (isTabular(f)) {
          patch(botId, { phase: `Analyse de « ${f.name} »…` });
          const r = await analyzeTabular(f, (pct) => patch(botId, { phase: `Analyse de « ${f.name} »… ${pct} %` }));
          parts.push({ text: r.text });
          if (r.note) notes.push(r.note);
          if (r.results?.code.length) downloads.push({ label: f.name.replace(/\.[^.]+$/, ''), results: r.results });
        } else {
          patch(botId, { phase: `Lecture de « ${f.name} »…` });
          const p = await prepareFile(f);
          parts.push(...p.parts);
          if (p.note) notes.push(p.note);
        }
      }
      parts.push({ text: question || 'Analyse ce(s) fichier(s) et résume ce qu’ils contiennent.' });
      patch(userId, { parts, notes: notes.length ? notes : undefined, downloads: downloads.length ? downloads : undefined });
      // 2. Historique + 3. réponse en flux
      await streamAnswer(botId, buildHistory(messagesRef.current.filter((m) => m.id !== userId && m.id !== botId), parts));
    } catch (e) {
      if ((e as Error).name === 'AbortError') patch(botId, (m) => ({ status: 'stopped', text: m.text }));
      else patch(botId, { status: 'error', text: (e as Error).message, limit: (e as { code?: string }).code === 'limit' });
    } finally {
      abort.current = null;
      setBusy(false);
      textarea.current?.focus();
      // enregistrement dans l'historique, une fois l'état à jour
      setTimeout(() => persist(messagesRef.current), 0);
      refreshPlan(); // compteur de messages du jour
    }
  };

  const canSend = !busy && (draft.trim().length > 0 || files.length > 0);
  const lastBotId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <div className="w-full">
      {/* Conversation */}
      {messages.length > 0 && (
        <div ref={listRef} className="mt-6 flex flex-col gap-6" aria-live="polite">
          {messages.map((m) => (
            <Message
              key={m.id}
              m={m}
              analyzeTabular={analyzeTabular}
              onOpenFiles={onOpenFiles}
              onRegenerate={!busy && m.id === lastBotId ? () => regenerate(m.id) : undefined}
            />
          ))}
          <div ref={endRef} />
        </div>
      )}

      {/* Zone de saisie */}
      <motion.div
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
        onDragEnter={(e) => {
          e.preventDefault();
          depth.current++;
          setOver(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          depth.current = Math.max(0, depth.current - 1);
          if (!depth.current) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          depth.current = 0;
          setOver(false);
          addFiles(e.dataTransfer.files);
        }}
        className={`${messages.length ? 'sticky bottom-4 mt-8' : 'mt-10'} z-10 rounded-[1.75rem] border bg-[#0e0e0e]/95 p-3 shadow-[0_28px_100px_-40px_rgba(255,255,255,0.25)] backdrop-blur transition-colors sm:p-4 ${
          over ? 'border-white/70 bg-[#161616]' : 'border-white/15 focus-within:border-white/35'
        }`}
      >
        <AnimatePresence initial={false}>
          {files.length > 0 && (
            <motion.ul initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-2 flex flex-wrap gap-2 overflow-hidden px-1 pt-1">
              {files.map((f, i) => (
                <motion.li
                  key={f.name + f.size}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex max-w-full items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] py-1.5 pr-1.5 pl-3 text-xs text-white"
                >
                  <FileIcon name={f.name} />
                  <span className="max-w-[12rem] truncate">{f.name}</span>
                  <span className="text-mist">{fmtBytes(f.size)}</span>
                  <button
                    type="button"
                    aria-label={`Retirer ${f.name}`}
                    onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}
                    className="grid size-5 place-items-center rounded-full text-mist hover:bg-white/10 hover:text-white"
                  >
                    ✕
                  </button>
                </motion.li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>

        <textarea
          ref={textarea}
          rows={messages.length ? 1 : 3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            const enter = e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing;
            if (enter && (prefs.enterSends || e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={over ? 'Lâchez vos fichiers ici…' : messages.length ? 'Répondre…' : 'Posez une question, ou déposez n’importe quel fichier…'}
          aria-label="Message pour l'assistant"
          className="block w-full resize-none bg-transparent px-2 pt-1.5 text-base text-white outline-none placeholder:text-mist sm:text-lg"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex items-center gap-2 rounded-full border border-white/15 px-3.5 py-2 text-sm text-mist transition hover:border-white/40 hover:text-white"
          >
            <span aria-hidden className="text-base leading-none">+</span> Joindre des fichiers
          </button>
          {busy ? (
            <button
              type="button"
              onClick={() => abort.current?.abort()}
              aria-label="Arrêter la réponse"
              title="Arrêter"
              className="grid size-10 place-items-center rounded-full border border-white/30 text-white transition hover:bg-white/10"
            >
              <span className="size-3 rounded-[3px] bg-white" />
            </button>
          ) : (
            <button
              type="button"
              onClick={send}
              disabled={!canSend}
              aria-label="Envoyer"
              title="Envoyer (Entrée)"
              className="grid size-10 place-items-center rounded-full bg-white text-black transition hover:bg-white/85 disabled:opacity-30"
            >
              <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M10 16V4M5 9l5-5 5 5" />
              </svg>
            </button>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </motion.div>
      <UsageLine />
      <p className="mt-3 text-center text-[11px] leading-5 text-mist/80">
        L'assistant peut se tromper : vérifiez les chiffres importants. Les fichiers CSV et Excel de permis sont analysés sur votre appareil ;
        seuls des totaux sont envoyés. Les autres fichiers joints sont envoyés au service d'IA (Google Gemini).
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ Messages */

function Message(props: {
  m: ChatMsg;
  analyzeTabular: AnalyzeTabular;
  onOpenFiles: (files: File[], query?: OfficialQuery) => void;
  onRegenerate?: () => void;
}) {
  const { need } = usePlan();
  return <MessageInner {...props} need={need} />;
}

function MessageInner({
  need,
  m,
  analyzeTabular,
  onOpenFiles,
  onRegenerate,
}: {
  need: (f: 'docs') => boolean;
  m: ChatMsg;
  analyzeTabular: AnalyzeTabular;
  onOpenFiles: (files: File[], query?: OfficialQuery) => void;
  onRegenerate?: () => void;
}) {
  if (m.role === 'user') {
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="flex flex-col items-end gap-2">
        {m.files && m.files.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2">
            {m.files.map((f) => (
              <span key={f.name + f.size} className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-white">
                <FileIcon name={f.name} />
                <span className="max-w-[14rem] truncate">{f.name}</span>
                <span className="text-mist">{fmtBytes(f.size)}</span>
              </span>
            ))}
          </div>
        )}
        {m.text && <div data-chat-user className="max-w-[85%] rounded-3xl bg-white/[0.08] px-5 py-3 text-[15px] leading-7 whitespace-pre-wrap text-white">{m.text}</div>}
        {m.notes?.map((n) => (
          <p key={n} className="max-w-[85%] text-right text-xs text-mist">⚠ {n}</p>
        ))}
        {m.downloads?.map((d) => (
          <button
            key={d.label}
            type="button"
            onClick={() => need('docs') && exportResultsByDate(d.results, `permis_${d.label}.csv`)}
            className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-white/85"
          >
            ⬇ Télécharger les {fmtInt(d.results.code.length)} permis en Excel
          </button>
        ))}
      </motion.div>
    );
  }

  const active = m.status === 'thinking' || m.status === 'streaming';
  const shown = useTypewriter(m.text, !!m.animate && m.status !== 'error', m.status === 'thinking' || m.status === 'streaming');
  const typing = shown.length < m.text.length;
  // action « récupérer les permis officiels » écrite par l'assistant (masquée dans le texte)
  const action = parseAction(m.text);
  const visible = stripAction(shown);
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="flex gap-3 sm:gap-4">
      <div className="mt-0.5 shrink-0">
        <Quark active={active || typing} />
      </div>
      <div className="min-w-0 flex-1">
        {m.status === 'thinking' && !m.text ? (
          <p className="thinking-text pt-0.5 text-[15px]">{m.phase || 'Réflexion…'}</p>
        ) : m.status === 'error' ? (
          <div role="alert" className="rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {m.text}
            {m.limit && <LimitButton />}
          </div>
        ) : (
          <div className={`md-body ${m.status === 'streaming' || typing ? 'is-streaming' : ''}`}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={typing || active ? undefined : TABLE_WITH_EXCEL}>
              {visible}
            </ReactMarkdown>
            {m.status === 'stopped' && <p className="mt-2 text-xs text-mist">Réponse arrêtée.</p>}
            {(m.status === 'done' || m.status === 'stopped') && !typing && m.text && (
              <AnswerActions text={stripAction(m.text)} onRegenerate={onRegenerate} />
            )}
            {action && m.status === 'done' && !typing && (
              <OfficialFetchCard id={m.id} query={action.query} autoStart={!!m.animate} analyzeTabular={analyzeTabular} onOpenFiles={onOpenFiles} />
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}

/** Tableaux des réponses : bouton « Excel » pour télécharger le tableau tel qu'il est affiché. */
function ExcelTable({ children }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLTableElement>(null);
  const { need } = usePlan();
  const save = () => {
    if (!need('docs')) return;
    const rows = Array.from(ref.current?.querySelectorAll('tr') ?? []).map((tr) =>
      Array.from(tr.querySelectorAll('th,td')).map((c) => (c as HTMLElement).innerText),
    );
    if (rows.length) exportRows(rows, `tableau_${new Date().toISOString().slice(0, 10)}.csv`);
  };
  return (
    <div className="my-2">
      <table ref={ref}>{children}</table>
      <button
        type="button"
        onClick={save}
        className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1 text-xs text-white transition hover:border-white/50 hover:bg-white/10"
      >
        ⬇ Excel
      </button>
    </div>
  );
}
const TABLE_WITH_EXCEL = { table: ExcelTable };

/** Barre d'actions sous une réponse : copier, PDF, Word, régénérer. */
function AnswerActions({ text, onRegenerate }: { text: string; onRegenerate?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [making, setMaking] = useState<'pdf' | 'docx' | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { need, can } = usePlan();
  const make = async (kind: 'pdf' | 'docx') => {
    if (!need('docs')) return;
    setMaking(kind);
    setFailed(null);
    try {
      const d = await import('../lib/documents');
      await (kind === 'pdf' ? d.downloadPdf(text) : d.downloadDocx(text));
    } catch (e) {
      console.error(e);
      setFailed('Le document n’a pas pu être créé.');
    } finally {
      setMaking(null);
    }
  };
  const btn = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-mist transition hover:bg-white/10 hover:text-white disabled:opacity-50';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1" aria-label="Actions sur la réponse">
      <button
        type="button"
        className={btn}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          } catch {
            setFailed('Copie impossible dans ce navigateur.');
          }
        }}
      >
        {copied ? '✓ Copié' : '⧉ Copier'}
      </button>
      <button type="button" className={btn} disabled={!!making} onClick={() => make('pdf')}>
        {making === 'pdf' ? 'Création du PDF…' : '⬇ PDF'}
        {!can('docs') && <PlanBadge plan="pro" />}
      </button>
      <button type="button" className={btn} disabled={!!making} onClick={() => make('docx')}>
        {making === 'docx' ? 'Création du Word…' : '⬇ Word'}
        {!can('docs') && <PlanBadge plan="pro" />}
      </button>
      {onRegenerate && (
        <button type="button" className={btn} onClick={onRegenerate}>
          ↻ Régénérer
        </button>
      )}
      {failed && <span className="text-xs text-red-200">{failed}</span>}
    </div>
  );
}

/** Bouton « Voir les formules » quand la limite du jour est atteinte. */
function LimitButton() {
  const { openPricing } = usePlan();
  return (
    <button type="button" onClick={() => openPricing()} className="mt-2 block rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-white/85">
      Voir les formules
    </button>
  );
}

/** « 3 / 10 messages aujourd'hui » sous la zone de saisie (formules Gratuit et Pro). */
function UsageLine() {
  const { plan, status, openPricing } = usePlan();
  if (plan === 'max' || status.setupMissing) return null;
  const limit = PLANS[plan].messages;
  return (
    <p className="mt-2 text-center text-[11px] text-mist">
      {status.used_today} / {limit} messages aujourd’hui
      {plan === 'free' && (
        <>
          {' · '}
          <button type="button" onClick={() => openPricing()} className="text-white underline decoration-white/30 underline-offset-2">
            Passer à Pro
          </button>
        </>
      )}
    </p>
  );
}

function FileIcon({ name }: { name: string }) {
  const ext = (name.split('.').pop() || '').slice(0, 4).toUpperCase();
  return <span className="rounded-md bg-white px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-black">{ext || 'FICHIER'}</span>;
}

/**
 * Effet « machine à écrire » : le texte reçu s'affiche caractère par caractère.
 * La vitesse s'adapte au retard, pour ne jamais trop traîner derrière la réponse.
 */
function useTypewriter(full: string, enabled: boolean, receiving: boolean): string {
  const reduce = useReducedMotion();
  const { typewriter } = usePrefs();
  const on = enabled && !reduce && typewriter;
  const [n, setN] = useState(on ? 0 : full.length);
  // position persistante : la boucle peut s'arrêter puis repartir sans recommencer au début
  const st = useRef({ pos: on ? 0 : full.length, raf: 0, last: 0, full, receiving });
  st.current.full = full;
  st.current.receiving = receiving;

  useEffect(() => {
    const s = st.current;
    if (!on) {
      setN(full.length);
      return;
    }
    if (s.raf) return; // déjà en cours
    s.last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - s.last);
      s.last = now;
      const target = s.full.length;
      const backlog = target - s.pos;
      if (backlog > 0) {
        const cps = 45 + backlog * 1.5; // caractères par seconde : régulier, accélère si la réponse est longue
        s.pos = Math.min(target, s.pos + Math.max(1, (cps * dt) / 1000));
        setN(Math.floor(s.pos));
      }
      s.raf = s.pos < s.full.length || s.receiving ? requestAnimationFrame(tick) : 0;
    };
    s.raf = requestAnimationFrame(tick);
  }, [on, full, receiving]);

  useEffect(
    () => () => {
      cancelAnimationFrame(st.current.raf);
      st.current.raf = 0;
    },
    [],
  );

  return on ? full.slice(0, n) : full;
}
