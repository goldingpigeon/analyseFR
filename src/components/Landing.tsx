import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Quark } from './Quark';
import { PricingCards } from './Pricing';
import type { Plan } from '../lib/plan';

/* ================================================================ Démo animée */

type Card = { title: string; meta: string; steps: string[]; done: string; buttons: string[] };
type Scenario = { question: string; answer: string; table?: string[][]; card?: Card; actions?: string[]; note?: string };

// Chiffres réels : base Sitadel (ministère), édition de novembre 2026.
const SCENARIOS: Scenario[] = [
  {
    question: 'Quels permis ont été accordés à Millau depuis janvier 2025 ? Je veux l’Excel.',
    answer: 'Je récupère les permis de Millau (code INSEE 12145) depuis le 1er janvier 2025.',
    card: {
      title: 'Permis officiels — 12145',
      meta: 'Locaux non résidentiels, Logements · depuis le 01/01/2025 · source : ministère (Sitadel)',
      steps: ['Locaux non résidentiels : téléchargement de 29 permis…', 'Logements : téléchargement de 53 permis…', 'Analyse sur votre appareil…'],
      done: '82 permis récupérés et analysés sur votre appareil.',
      buttons: ['⬇ Locaux non résidentiels (29) en Excel', '⬇ Logements (53) en Excel'],
    },
  },
  {
    question: 'Quelles communes de l’Aveyron créent le plus de logements en 2026 ?',
    answer: 'D’après les permis autorisés de janvier à octobre 2026 (531 permis, 1 389 logements dans 183 communes) :',
    table: [
      ['Commune', 'Logements', 'Permis'],
      ['Rodez (12202)', '556', '21'],
      ['Onet-le-Château (12176)', '128', '16'],
      ['Espalion (12096)', '72', '7'],
      ['Millau (12145)', '48', '26'],
    ],
    note: 'Rodez concentre à elle seule 40 % des logements autorisés du département.',
    actions: ['⧉ Copier', '⬇ Excel', '⬇ PDF'],
  },
  {
    question: 'Rédige un courrier pour proposer mes services de coordonnateur SPS au promoteur.',
    answer:
      'Proposition de mission de coordination SPS\n\nMadame, Monsieur,\n\nVotre opération vient d’obtenir son permis de construire. Une opération de cette taille nécessite la désignation d’un coordonnateur SPS avant la consultation des entreprises. Je vous propose une mission adaptée…',
    actions: ['⧉ Copier', '⬇ PDF', '⬇ Word'],
  },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useDemo(paused: boolean) {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [q, setQ] = useState('');
  const [phase, setPhase] = useState<'typing' | 'thinking' | 'answer' | 'card' | 'done'>('typing');
  const [a, setA] = useState('');
  const [step, setStep] = useState(0);
  const [cardDone, setCardDone] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const s = SCENARIOS[i];
    if (reduce) {
      setQ(s.question);
      setA(s.answer);
      setCardDone(true);
      setPhase('done');
      const t = setTimeout(() => setI((x) => (x + 1) % SCENARIOS.length), 6000);
      return () => clearTimeout(t);
    }
    (async () => {
      setQ('');
      setA('');
      setStep(0);
      setCardDone(false);
      setPhase('typing');
      await sleep(500);
      for (let k = 1; k <= s.question.length && alive.current; k++) {
        setQ(s.question.slice(0, k));
        await sleep(26 + Math.random() * 30);
      }
      await sleep(350);
      setPhase('thinking');
      await sleep(1300);
      setPhase('answer');
      for (let k = 1; k <= s.answer.length && alive.current; k += 2) {
        setA(s.answer.slice(0, k));
        await sleep(14);
      }
      setA(s.answer);
      if (s.card) {
        setPhase('card');
        for (let k = 0; k < s.card.steps.length && alive.current; k++) {
          setStep(k);
          await sleep(1100);
        }
        setCardDone(true);
      }
      setPhase('done');
      await sleep(s.card ? 4200 : 5200);
      if (alive.current) setI((x) => (x + 1) % SCENARIOS.length);
    })();
    return () => {
      alive.current = false;
    };
  }, [i, reduce]);

  void paused;
  return { s: SCENARIOS[i], i, q, phase, a, step, cardDone };
}

function DemoWindow() {
  const { s, i, q, phase, a, step, cardDone } = useDemo(false);
  const showAnswer = phase !== 'typing' && phase !== 'thinking';
  return (
    <div className="relative">
      <div className="orbit orbit-one" aria-hidden="true" />
      <div className="orbit orbit-two" aria-hidden="true" />
      <div
        className="relative overflow-hidden rounded-[1.75rem] border border-white/15 bg-[#0e0e0e]/95 shadow-[0_40px_120px_-50px_rgba(255,255,255,0.35)] backdrop-blur"
        aria-label="Démonstration : exemple de conversation avec l’assistant"
        role="img"
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3.5">
          <span className="size-2.5 rounded-full bg-white/20" />
          <span className="size-2.5 rounded-full bg-white/20" />
          <span className="size-2.5 rounded-full bg-white/20" />
          <span className="ml-3 text-xs text-mist">Exemple de conversation</span>
          <span className="ml-auto flex gap-1.5">
            {SCENARIOS.map((_, k) => (
              <span key={k} className={`h-1.5 rounded-full transition-all duration-500 ${k === i ? 'w-5 bg-white' : 'w-1.5 bg-white/25'}`} />
            ))}
          </span>
        </div>

        <div className="flex min-h-[25rem] flex-col gap-4 p-5 sm:min-h-[27rem] sm:p-6">
          {/* question */}
          <div className="flex justify-end">
            <div className="max-w-[88%] rounded-3xl bg-white/[0.09] px-4 py-2.5 text-[14px] leading-6 text-white">
              {q}
              {phase === 'typing' && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-white" />}
            </div>
          </div>

          {/* réponse */}
          {phase !== 'typing' && (
            <motion.div key={`r${i}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
              <div className="mt-0.5 shrink-0">
                <Quark active={phase !== 'done'} size={22} />
              </div>
              <div className="min-w-0 flex-1 text-[14px] leading-6 text-foam">
                {phase === 'thinking' && <p className="thinking-text">Réflexion…</p>}
                {showAnswer && (
                  <>
                    <p className="whitespace-pre-line">{a}</p>
                    {s.table && phase === 'done' && (
                      <motion.table initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 w-full text-left text-[13px]">
                        <tbody>
                          {s.table.map((row, r) => (
                            <motion.tr
                              key={r}
                              initial={{ opacity: 0, x: -6 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: r * 0.12 }}
                              className={r === 0 ? 'text-white' : 'border-t border-white/10 text-foam'}
                            >
                              {row.map((c, k) => (
                                <td key={k} className={`py-1.5 pr-3 ${r === 0 ? 'font-semibold' : ''} ${k > 0 ? 'text-right tabular-nums' : ''}`}>
                                  {c}
                                </td>
                              ))}
                            </motion.tr>
                          ))}
                        </tbody>
                      </motion.table>
                    )}
                    {s.note && phase === 'done' && (
                      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-2 text-mist">
                        {s.note}
                      </motion.p>
                    )}
                    {s.card && (phase === 'card' || phase === 'done') && (
                      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-3 rounded-2xl border border-white/15 bg-white/[0.03] p-3.5">
                        <div className="flex items-start gap-2.5">
                          <Quark active={!cardDone} size={18} />
                          <div className="min-w-0">
                            <p className="text-[13px] font-medium text-white">{s.card.title}</p>
                            <p className="text-[11px] text-mist">{s.card.meta}</p>
                            {!cardDone ? (
                              <p className="thinking-text mt-2 text-[13px]">{s.card.steps[step]}</p>
                            ) : (
                              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                                <p className="mt-2 text-[13px] text-white">{s.card.done}</p>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {s.card.buttons.map((b, k) => (
                                    <motion.span
                                      key={b}
                                      initial={{ opacity: 0, scale: 0.9 }}
                                      animate={{ opacity: 1, scale: 1 }}
                                      transition={{ delay: 0.15 + k * 0.12, type: 'spring', stiffness: 400, damping: 22 }}
                                      className="rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-black"
                                    >
                                      {b}
                                    </motion.span>
                                  ))}
                                </div>
                              </motion.div>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    )}
                    {s.actions && phase === 'done' && (
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-3 flex gap-1">
                        {s.actions.map((b) => (
                          <span key={b} className="rounded-lg px-2 py-1 text-[11px] text-mist ring-1 ring-white/10">
                            {b}
                          </span>
                        ))}
                      </motion.div>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ================================================================ Page d'accueil */

const FEATURES = [
  { icon: '◎', title: 'Données officielles, en direct', text: 'Les permis viennent de la base Sitadel du ministère, mise à jour chaque mois. Aucun fichier à télécharger.' },
  { icon: '▦', title: 'Toute la France', text: 'Une commune (code INSEE), plusieurs communes ou un département entier : demandez simplement en français.' },
  { icon: '⬇', title: 'Excel, PDF, Word', text: 'Listes prêtes pour Excel, rapports et courriers mis en page en un clic, à partir de chaque réponse.' },
  { icon: '◈', title: 'Vos fichiers restent chez vous', text: 'Les fichiers de permis sont analysés sur votre appareil : seuls des totaux sont envoyés à l’IA.' },
];

const STEPS = [
  ['01', 'Posez votre question', '« Les permis de Millau depuis janvier », « les gros chantiers de l’Aveyron »…'],
  ['02', 'L’assistant récupère et analyse', 'Il interroge la base officielle, filtre et résume les résultats en quelques secondes.'],
  ['03', 'Exportez et prospectez', 'Téléchargez l’Excel, le rapport PDF ou le courrier prêt à envoyer.'],
];

const FAQ = [
  ['D’où viennent les données ?', 'De la base Sitadel publiée par le ministère de la Transition écologique (data.gouv.fr / DiDo) : permis de construire, d’aménager et de démolir, depuis 2013.'],
  ['Est-ce vraiment gratuit ?', 'Oui : la formule Gratuit donne 10 messages par jour et tout l’espace de travail, sans carte bancaire. Pro et Max ajoutent la récupération automatique et les exports.'],
  ['Puis-je arrêter quand je veux ?', 'Oui, les abonnements sont sans engagement et se résilient en deux clics depuis l’espace client.'],
  ['Mes fichiers sont-ils envoyés quelque part ?', 'Non : les fichiers CSV et Excel de permis sont lus par votre navigateur. Seuls des totaux (par commune, par mois) sont transmis à l’IA pour répondre.'],
];

export function Landing({ onSignIn, onSignUp, onWorkspace }: { onSignIn: () => void; onSignUp: () => void; onWorkspace: () => void }) {
  const choose = (_p: Plan) => onSignUp();
  return (
    <div className="landing-page min-h-dvh text-foam">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/70 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <a href="#haut" className="flex items-center gap-2" aria-label="Haut de la page">
            <Quark active={false} size={28} />
          </a>
          <nav className="hidden items-center gap-6 text-sm text-mist md:flex">
            <a href="#fonctionnement" className="hover:text-white">Fonctionnement</a>
            <a href="#tarifs" className="hover:text-white">Tarifs</a>
            <a href="#questions" className="hover:text-white">Questions</a>
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onSignIn} className="rounded-full px-4 py-2 text-sm text-mist transition hover:text-white">
              Se connecter
            </button>
            <button type="button" onClick={onSignUp} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black transition hover:bg-white/85">
              Commencer
            </button>
          </div>
        </div>
      </header>

      <main id="haut">
        {/* Héros */}
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pt-14 pb-20 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:pt-20">
          <div>
            <motion.p
              className="mb-5 flex items-center gap-3 text-xs font-medium tracking-[0.22em] text-mist uppercase"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <motion.span className="size-1.5 rounded-full bg-white" animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 2.4, repeat: Infinity }} />
              Permis de construire · France entière
            </motion.p>
            <motion.h1
              className="font-display text-5xl leading-[1.02] font-medium tracking-[-0.05em] text-balance text-white sm:text-6xl lg:text-7xl"
              initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            >
              Tous les permis de France,
              <span className="text-white/45"> en une question.</span>
            </motion.h1>
            <motion.p
              className="mt-6 max-w-xl text-base leading-7 text-mist sm:text-lg"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3, duration: 0.7 }}
            >
              Demandez en français : l’assistant récupère les permis officiels, les analyse et vous rend un Excel, un rapport ou un courrier prêt à envoyer.
            </motion.p>
            <motion.div className="mt-8 flex flex-wrap items-center gap-3" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>
              <button type="button" onClick={onSignUp} className="group rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-black transition hover:bg-white/85">
                Commencer gratuitement <span className="ml-2 inline-block transition-transform group-hover:translate-x-1">→</span>
              </button>
              <button type="button" onClick={onWorkspace} className="rounded-full border border-white/25 px-5 py-3.5 text-sm text-white transition hover:border-white/60">
                Essayer sans compte
              </button>
            </motion.div>
            <p className="mt-4 text-xs text-mist">Gratuit · sans carte bancaire · 10 messages par jour</p>
          </div>
          <motion.div initial={{ opacity: 0, scale: 0.96, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}>
            <DemoWindow />
          </motion.div>
        </section>

        {/* Points forts */}
        <section className="border-t border-white/10">
          <div className="mx-auto grid max-w-7xl gap-px overflow-hidden px-5 py-16 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
            {FEATURES.map((f, k) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ delay: k * 0.08, duration: 0.5 }}
                className="p-5"
              >
                <span className="grid size-10 place-items-center rounded-full border border-white/20 text-lg text-white">{f.icon}</span>
                <h3 className="mt-4 font-display text-lg text-white">{f.title}</h3>
                <p className="mt-2 text-sm leading-6 text-mist">{f.text}</p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Fonctionnement */}
        <section id="fonctionnement" className="scroll-mt-20 border-t border-white/10">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
            <h2 className="max-w-2xl font-display text-4xl leading-tight font-medium tracking-tight text-white sm:text-5xl">Trois étapes, quelques secondes.</h2>
            <div className="mt-12 grid gap-8 md:grid-cols-3">
              {STEPS.map(([n, t, d], k) => (
                <motion.div
                  key={n}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-40px' }}
                  transition={{ delay: k * 0.1, duration: 0.5 }}
                  className="border-t border-white/15 pt-5"
                >
                  <p className="font-display text-sm text-white/50">{n}</p>
                  <h3 className="mt-2 font-display text-xl text-white">{t}</h3>
                  <p className="mt-2 text-sm leading-6 text-mist">{d}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Tarifs */}
        <section id="tarifs" className="scroll-mt-20 border-t border-white/10">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <h2 className="font-display text-4xl leading-tight font-medium tracking-tight text-white sm:text-5xl">Des formules simples.</h2>
            <p className="mt-3 max-w-xl text-mist">Commencez gratuitement, passez à Pro ou Max quand vous en avez besoin. Sans engagement.</p>
            <div className="mt-10">
              <PricingCards onChoose={choose} />
            </div>
          </div>
        </section>

        {/* Questions */}
        <section id="questions" className="scroll-mt-20 border-t border-white/10">
          <div className="mx-auto max-w-3xl px-5 py-20 sm:px-8">
            <h2 className="font-display text-4xl font-medium tracking-tight text-white">Questions fréquentes</h2>
            <div className="mt-8 divide-y divide-white/10 border-y border-white/10">
              {FAQ.map(([q, r]) => (
                <details key={q} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-white">
                    {q}
                    <span className="text-mist transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 text-sm leading-6 text-mist">{r}</p>
                </details>
              ))}
            </div>
            <div className="mt-14 text-center">
              <button type="button" onClick={onSignUp} className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-black transition hover:bg-white/85">
                Créer mon compte gratuit
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col-reverse gap-3 px-5 py-6 text-xs text-mist sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>
            <span className="text-white">tamim k.</span> · 2026
          </span>
          <span>Données : base Sitadel, ministère de la Transition écologique.</span>
        </div>
      </footer>
    </div>
  );
}
