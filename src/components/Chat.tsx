import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { askAssistant, isTabular, prepareFile, type ApiMsg, type Part } from '../lib/ai';
import { fmtBytes } from '../lib/fr';
import { deleteConversation, HistoryError, listConversations, loadConversation, renameConversation, saveConversation, type ConvSummary } from '../lib/history';
import { Icon } from './Icon';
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
  const [messages, setMessagesState] = useState<ChatMsg[]>([]);
  /** Toujours à jour, même quand le panneau de chat n'est plus affiché : c'est ce qui est enregistré. */
  const messagesRef = useRef<ChatMsg[]>([]);
  const setMessages = useCallback((u: ChatMsg[] | ((ms: ChatMsg[]) => ChatMsg[])) => {
    messagesRef.current = typeof u === 'function' ? u(messagesRef.current) : u;
    setMessagesState(messagesRef.current);
  }, []);
  const [convId, setConvId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [list, setList] = useState<ConvSummary[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyMissing, setHistoryMissing] = useState(false);
  /** Incrémenté à chaque nouvelle conversation (nouveau message d'accueil). */
  const [epoch, setEpoch] = useState(0);
  const lastContext = useRef<string | null>(null);
  /** Conversation affichée. Un nouvel objet à chaque changement : une réponse tardive ne touche jamais la suivante. */
  const conv = useRef<{ id: string | null }>({ id: null });
  /** Réponse en cours, pour pouvoir l'arrêter. */
  const abort = useRef<AbortController | null>(null);
  const stop = useCallback(() => abort.current?.abort(), []);
  const saving = useRef<Promise<void>>(Promise.resolve());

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
    conv.current = { id: null };
    lastContext.current = null;
    setEpoch((e) => e + 1);
  }, [setMessages]);

  // Changement d'utilisateur : on repart de zéro et on charge son historique.
  useEffect(() => {
    stop();
    startNew();
    setList([]);
    setDraft('');
    setFiles([]);
    if (userId) refresh();
  }, [stop, userId, refresh, startNew]);

  const open = useCallback(async (id: string) => {
    const mine = { id };
    const before = conv.current;
    conv.current = mine;
    setConvId(id);
    try {
      const ms = await loadConversation(id);
      if (conv.current !== mine) return; // une autre conversation a été ouverte entre-temps
      setMessages(ms);
      lastContext.current = null;
    } catch (e) {
      if (conv.current === mine) {
        conv.current = before;
        setConvId(before.id);
      }
      onError(e);
    }
  }, [setMessages]);

  const remove = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id);
        setList((l) => l.filter((c) => c.id !== id));
        if (conv.current.id === id) startNew();
      } catch (e) {
        onError(e);
      }
    },
    [startNew],
  );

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

  /** Enregistre la conversation après chaque réponse, une à la fois et toujours sous le bon identifiant. */
  const persist = useCallback(() => {
    const ms = messagesRef.current;
    const target = conv.current;
    if (!userId || !ms.length) return;
    saving.current = saving.current.then(async () => {
      try {
        target.id = await saveConversation(target.id, ms);
        if (conv.current === target) setConvId(target.id);
        refresh();
      } catch (e) {
        onError(e);
      }
    });
  }, [userId, refresh]);

  return {
    messages, messagesRef, setMessages, lastContext, convId, busy, setBusy, epoch, draft, setDraft, files, setFiles, abort, stop,
    list, listLoading, historyError, historyMissing, refresh, startNew, open, remove, rename, persist,
  };
}
export type ChatState = ReturnType<typeof useChatState>;

export type AnalyzeTabular = (file: File, onProgress: (pct: number) => void, signal?: AbortSignal) => Promise<{ text: string; note?: string; results?: Results }>;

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
  const { messages, messagesRef, setMessages, lastContext, busy, setBusy, persist, draft, setDraft, files, setFiles, abort } = chat;
  const { refresh: refreshPlan } = usePlan();
  const prefs = usePrefs();
  const [over, setOver] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const depth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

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
    if (!messages.length) return;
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
      else if ((m.status === 'done' || m.status === 'stopped') && m.text) history.push({ role: 'model', parts: [{ text: m.text }] });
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
  const streamAnswer = async (botId: string, history: ApiMsg[], signal: AbortSignal) => {
    signal.throwIfAborted();
    patch(botId, { phase: 'Réflexion…' });
    await askAssistant(history, (delta) => patch(botId, (m) => ({ text: m.text + delta, status: 'streaming' })), signal);
    patch(botId, (m) => ({ status: 'done', text: m.text || "_(L'assistant n'a rien répondu.)_" }));
  };

  /** Fin d'une réponse (réussie ou non) : on libère le chat et on enregistre. */
  const fail = (botId: string, e: unknown) => {
    if ((e as Error).name === 'AbortError') patch(botId, { status: 'stopped' });
    else patch(botId, { status: 'error', text: (e as Error).message, limit: (e as { code?: string }).code === 'limit' });
  };
  const finish = (ctrl: AbortController) => {
    if (abort.current === ctrl) abort.current = null;
    setBusy(false);
    persist();
    refreshPlan(); // compteur de messages du jour
  };

  /** Régénère une réponse : la remplace par une nouvelle, à partir du même message. */
  const regenerate = async (oldBotId: string) => {
    if (abort.current) return;
    const ctrl = (abort.current = new AbortController());
    const ms = messagesRef.current;
    const idx = ms.findIndex((m) => m.id === oldBotId);
    const user = ms[idx - 1];
    if (idx < 1 || user?.role !== 'user') {
      abort.current = null;
      return;
    }
    const botId = uid();
    setBusy(true);
    setMessages([...ms.slice(0, idx), { id: botId, role: 'assistant', text: '', status: 'thinking', phase: 'Réflexion…', animate: true }]);
    try {
      await streamAnswer(botId, buildHistory(ms.slice(0, idx - 1), user.parts ?? [{ text: user.text }]), ctrl.signal);
    } catch (e) {
      fail(botId, e);
    } finally {
      finish(ctrl);
    }
  };

  const send = async () => {
    const question = draft.trim();
    if ((!question && !files.length) || abort.current) return;
    const ctrl = (abort.current = new AbortController());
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
          const r = await analyzeTabular(f, (pct) => patch(botId, { phase: `Analyse de « ${f.name} »… ${pct} %` }), ctrl.signal);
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
      await streamAnswer(botId, buildHistory(messagesRef.current.filter((m) => m.id !== userId && m.id !== botId), parts), ctrl.signal);
    } catch (e) {
      fail(botId, e);
    } finally {
      finish(ctrl);
      textarea.current?.focus();
    }
  };

  const canSend = !busy && (draft.trim().length > 0 || files.length > 0);
  const lastBotId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <div className={`flex w-full flex-col ${messages.length ? 'flex-1' : ''}`}>
      {/* Conversation */}
      {messages.length > 0 && (
        <div ref={listRef} className="flex flex-1 flex-col gap-7 pb-8" aria-live="polite">
          {messages.map((m) => (
            <Message
              key={m.id}
              m={m}
              analyzeTabular={analyzeTabular}
              onOpenFiles={onOpenFiles}
              onRegenerate={!busy && m.id === lastBotId ? () => regenerate(m.id) : undefined}
            />
          ))}
        </div>
      )}

      {/* Zone de saisie */}
      <div className={messages.length ? 'sticky bottom-0 z-10 bg-ink pb-3' : 'mt-8'}>
      <div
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
        className={`rounded-2xl border bg-panel p-3 transition-colors ${over ? 'border-accent bg-accent/10' : 'border-white/14 focus-within:border-white/35'}`}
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
                  <span className="text-muted">{fmtBytes(f.size)}</span>
                  <button
                    type="button"
                    aria-label={`Retirer ${f.name}`}
                    onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}
                    className="grid size-5 cursor-pointer place-items-center rounded text-muted hover:bg-white/10 hover:text-white"
                  >
                    <Icon name="close" className="size-3.5" />
                  </button>
                </motion.li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>

        <textarea
          ref={textarea}
          id="message"
          rows={messages.length ? 1 : 2}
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
          className="block w-full resize-none bg-transparent px-2 pt-1.5 text-base text-white !outline-none placeholder:text-muted"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="btn btn-quiet btn-sm"
          >
            <Icon name="plus" /> Joindre des fichiers
          </button>
          {busy ? (
            <button
              type="button"
              onClick={chat.stop}
              aria-label="Arrêter la réponse"
              title="Arrêter"
              className="grid size-9 cursor-pointer place-items-center rounded-xl border border-white/30 text-white transition hover:bg-white/10"
            >
              <span className="size-3 rounded-[3px] bg-white" />
            </button>
          ) : (
            <button
              type="button"
              onClick={send}
              disabled={!canSend}
              aria-label="Envoyer"
              title={prefs.enterSends ? 'Envoyer (Entrée)' : 'Envoyer (Ctrl + Entrée)'}
              className="grid size-9 cursor-pointer place-items-center rounded-xl bg-accent text-ink transition hover:bg-accent-strong disabled:cursor-default disabled:bg-white/12 disabled:text-white/40"
            >
              <Icon name="arrowUp" />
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
      </div>
      <UsageLine />
      </div>
      {!messages.length && (
        <p className="mx-auto mt-2 max-w-xl text-center text-xs leading-5 text-pretty text-muted">
          L'assistant peut se tromper. Les CSV et Excel de permis sont analysés sur votre appareil : seuls des totaux sont envoyés.
          Les autres fichiers joints sont transmis au service d'IA.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ Messages */

interface MessageProps {
  m: ChatMsg;
  analyzeTabular: AnalyzeTabular;
  onOpenFiles: (files: File[], query?: OfficialQuery) => void;
  onRegenerate?: () => void;
}

/** Seul le message qui change est redessiné pendant que la réponse arrive. */
const Message = memo(
  (p: MessageProps) => (p.m.role === 'user' ? <UserMessage m={p.m} /> : <BotMessage {...p} />),
  (a, b) => a.m === b.m && !!a.onRegenerate === !!b.onRegenerate,
);

function UserMessage({ m }: { m: ChatMsg }) {
  const { need } = usePlan();
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="flex flex-col items-end gap-2">
        {m.files && m.files.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2">
            {m.files.map((f) => (
              <span key={f.name + f.size} className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-white">
                <FileIcon name={f.name} />
                <span className="max-w-[14rem] truncate">{f.name}</span>
                <span className="text-muted">{fmtBytes(f.size)}</span>
              </span>
            ))}
          </div>
        )}
        {m.text && <div data-chat-user className="max-w-[85%] rounded-2xl rounded-br-md bg-raised px-4 py-2.5 text-[15px] leading-7 whitespace-pre-wrap text-white">{m.text}</div>}
        {m.notes?.map((n) => (
          <p key={n} className="max-w-[85%] text-right text-xs text-muted">{n}</p>
        ))}
        {m.downloads?.map((d) => (
          <button
            key={d.label}
            type="button"
            onClick={() => need('docs') && exportResultsByDate(d.results, `permis_${d.label}`)}
            className="btn btn-primary"
          >
            <Icon name="download" /> Télécharger les {fmtInt(d.results.code.length)} permis en Excel
          </button>
        ))}
      </motion.div>
    );
}

function BotMessage({ m, analyzeTabular, onOpenFiles, onRegenerate }: MessageProps) {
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
          <div role="alert" className="alert">
            {m.text}
            {m.limit ? (
              <LimitButton />
            ) : (
              onRegenerate && (
                <button type="button" onClick={onRegenerate} className="btn btn-ghost btn-sm mt-3 flex">
                  <Icon name="refresh" /> Réessayer
                </button>
              )
            )}
          </div>
        ) : (
          <div className={`md-body ${m.status === 'streaming' || typing ? 'is-streaming' : ''}`}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={typing || active ? LINKS : LINKS_AND_EXCEL}>
              {visible}
            </ReactMarkdown>
            {m.status === 'stopped' && <p className="text-xs text-muted">Réponse arrêtée.</p>}
            {(m.status === 'done' || m.status === 'stopped') && !typing && (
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
  const { need, can } = usePlan();
  const save = () => {
    if (!need('docs')) return;
    const rows = Array.from(ref.current?.querySelectorAll('tr') ?? []).map((tr) =>
      Array.from(tr.querySelectorAll('th,td')).map((c) => (c as HTMLElement).innerText),
    );
    if (rows.length) exportRows(rows, `tableau_${new Date().toISOString().slice(0, 10)}`);
  };
  return (
    <div className="my-2">
      <table ref={ref}>{children}</table>
      <button
        type="button"
        onClick={save}
        className="btn btn-ghost btn-sm mt-3"
      >
        <Icon name="download" /> Excel {!can('docs') && <PlanBadge plan="pro" />}
      </button>
    </div>
  );
}
/** Les liens s'ouvrent dans un nouvel onglet : la conversation reste ouverte. */
const LINKS: Components = {
  a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" />,
};
const LINKS_AND_EXCEL: Components = { ...LINKS, table: ExcelTable };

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
  const btn = 'btn btn-quiet btn-sm';
  return (
    <div className="-ml-2.5 mt-3 flex flex-wrap items-center gap-1" aria-label="Actions sur la réponse">
      {text && <><button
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
        <Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copié' : 'Copier'}
      </button>
      <button type="button" className={btn} disabled={!!making} onClick={() => make('pdf')}>
        <Icon name="download" /> {making === 'pdf' ? 'Création du PDF…' : 'PDF'}
        {!can('docs') && <PlanBadge plan="pro" />}
      </button>
      <button type="button" className={btn} disabled={!!making} onClick={() => make('docx')}>
        <Icon name="download" /> {making === 'docx' ? 'Création du Word…' : 'Word'}
        {!can('docs') && <PlanBadge plan="pro" />}
      </button></>}
      {onRegenerate && (
        <button type="button" className={btn} onClick={onRegenerate}>
          <Icon name="refresh" /> {text ? 'Régénérer' : 'Réessayer'}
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
    <button type="button" onClick={() => openPricing()} className="btn btn-primary btn-sm mt-3 flex">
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
    <p className="mt-2.5 text-center text-xs text-muted">
      {Math.min(status.used_today, limit)} / {limit} messages aujourd’hui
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
  return <span className="rounded bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold text-fg">{ext || 'FICHIER'}</span>;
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
      s.pos = full.length;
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
