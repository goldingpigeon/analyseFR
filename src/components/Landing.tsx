import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Icon } from './Icon';
import { Quark } from './Quark';
import { Logo } from './Logo';
import { LegalLinks } from './LegalPages';
import { CARTE, CarteFrance, DepRanking } from './CarteFrance';
import { fmtInt } from '../lib/fr';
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
      buttons: ['Locaux non résidentiels (29) en Excel', 'Logements (53) en Excel'],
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
    actions: ['Copier', 'Excel'],
  },
  {
    question: 'Rédige un courrier pour proposer mes services de coordonnateur SPS au promoteur.',
    answer:
      'Proposition de mission de coordination SPS\n\nMadame, Monsieur,\n\nVotre opération vient d’obtenir son permis de construire. Une opération de cette taille nécessite la désignation d’un coordonnateur SPS avant la consultation des entreprises. Je vous propose une mission adaptée…',
    actions: ['Copier', 'PDF', 'Word'],
  },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** La toute première question s'affiche d'emblée : jamais de fenêtre vide à l'arrivée. */
let firstRun = true;

function useDemo() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [q, setQ] = useState('');
  const [phase, setPhase] = useState<'typing' | 'thinking' | 'answer' | 'card' | 'done'>('typing');
  const [a, setA] = useState('');
  const [step, setStep] = useState(0);
  const [cardDone, setCardDone] = useState(false);

  useEffect(() => {
    let alive = true; // propre à chaque passage : une ancienne boucle ne reprend jamais la main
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
      const skipTyping = firstRun;
      firstRun = false;
      setQ(skipTyping ? s.question : '');
      setA('');
      setStep(0);
      setCardDone(false);
      setPhase('typing');
      await sleep(500);
      if (!alive) return;
      for (let k = 1; k <= s.question.length && alive && !skipTyping; k++) {
        setQ(s.question.slice(0, k));
        await sleep(26 + Math.random() * 30);
        if (!alive) return;
      }
      await sleep(350);
      if (!alive) return;
      setPhase('thinking');
      await sleep(1300);
      if (!alive) return;
      setPhase('answer');
      for (let k = 1; k <= s.answer.length && alive; k += 2) {
        setA(s.answer.slice(0, k));
        await sleep(14);
        if (!alive) return;
      }
      setA(s.answer);
      if (s.card) {
        setPhase('card');
        for (let k = 0; k < s.card.steps.length && alive; k++) {
          setStep(k);
          await sleep(1100);
          if (!alive) return;
        }
        setCardDone(true);
      }
      setPhase('done');
      await sleep(s.card ? 4200 : 5200);
      if (!alive) return;
      if (alive) setI((x) => (x + 1) % SCENARIOS.length);
    })();
    return () => {
      alive = false;
    };
  }, [i, reduce]);

  return { s: SCENARIOS[i], i, q, phase, a, step, cardDone };
}

function DemoWindow() {
  const { s, i, q, phase, a, step, cardDone } = useDemo();
  const showAnswer = phase !== 'typing' && phase !== 'thinking';
  return (
    <div className="relative">
      <div
        className="relative overflow-hidden rounded-2xl border border-line bg-panel"
        aria-label="Démonstration : exemple de conversation avec l’assistant"
        role="img"
      >
        <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
          <span className="text-sm text-muted">Exemple de conversation</span>
          <span className="ml-auto flex gap-1.5">
            {SCENARIOS.map((_, k) => (
              <span key={k} className={`h-1.5 rounded-full transition-all duration-500 ${k === i ? 'w-5 bg-accent' : 'w-1.5 bg-white/25'}`} />
            ))}
          </span>
        </div>

        <div className="flex h-[35rem] flex-col gap-4 overflow-hidden p-5 sm:h-[30rem] sm:p-6">
          {/* question */}
          <div className="flex justify-end">
            <div className="max-w-[88%] rounded-2xl border border-accent/20 bg-raised px-4 py-2.5 text-[14px] leading-6 text-white">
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
              <div className="min-w-0 flex-1 text-[14px] leading-6 text-fg">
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
                              className={r === 0 ? 'text-white' : 'border-t border-line text-fg'}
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
                      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-2 text-muted">
                        {s.note}
                      </motion.p>
                    )}
                    {s.card && (phase === 'card' || phase === 'done') && (
                      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-3 rounded-2xl border border-line bg-white/[0.03] p-3.5">
                        <div className="flex items-start gap-2.5">
                          <Quark active={!cardDone} size={18} />
                          <div className="min-w-0">
                            <p className="text-[13px] font-medium text-white">{s.card.title}</p>
                            <p className="text-[11px] text-muted">{s.card.meta}</p>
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
                                      className="rounded-md bg-action px-3 py-1.5 text-[11px] font-medium text-white"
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
                          <span key={b} className="rounded-lg px-2 py-1 text-[11px] text-muted ring-1 ring-white/10">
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
  ['Données officielles', 'Les permis viennent de la base Sitadel du ministère, mise à jour chaque mois.'],
  ['Toute la France', 'Une commune, plusieurs communes ou un département entier.'],
  ['Excel, PDF, Word', 'Des listes prêtes à trier, des rapports et des courriers mis en page.'],
  ['Vos fichiers restent chez vous', 'Ils sont lus par votre navigateur : seuls des totaux sont envoyés à l’IA.'],
];

const STEPS = [
  ['Posez votre question', '« Les permis de Millau depuis janvier », « les gros chantiers de l’Aveyron »…'],
  ['L’assistant récupère et analyse', 'Il interroge la base officielle, filtre et résume les résultats en quelques secondes.'],
  ['Exportez et prospectez', 'Téléchargez l’Excel, le rapport PDF ou le courrier prêt à envoyer.'],
];

const FAQ = [
  ['D’où viennent les données ?', 'De la base Sitadel publiée par le ministère de la Transition écologique (data.gouv.fr / DiDo) : permis de construire, d’aménager et de démolir, depuis 2013.'],
  ['Est-ce vraiment gratuit ?', 'Oui : la formule Gratuit donne 10 messages par jour et tout l’espace de travail, sans carte bancaire. Pro et Max ajoutent la récupération automatique et les exports.'],
  ['Puis-je arrêter quand je veux ?', 'Oui, les abonnements sont sans engagement et se résilient en deux clics depuis l’espace client.'],
  ['Mes fichiers sont-ils envoyés quelque part ?', 'Non : les fichiers CSV et Excel de permis sont lus par votre navigateur. Seuls des totaux (par commune, par mois) sont transmis à l’IA pour répondre.'],
];

export function Landing({ onSignIn, onSignUp, onWorkspace }: { onSignIn: () => void; onSignUp: (plan?: Plan) => void; onWorkspace: () => void }) {
  const [dep, setDep] = useState<string | null>(null);
  const annee = CARTE.depuis.slice(0, 4);
  return (
    <div className="min-h-dvh text-fg">
      <header className="sticky top-0 z-30 border-b border-line bg-ink">
        <div className="mx-auto flex h-16 max-w-[84rem] items-center gap-3 px-4 sm:px-8">
          <a href="#haut" className="rounded-lg" aria-label="analyseFR, haut de la page">
            <Logo />
          </a>
          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Sections">
            <a href="#fonctionnement" className="btn btn-quiet btn-sm">Fonctionnement</a>
            <a href="#tarifs" className="btn btn-quiet btn-sm">Tarifs</a>
            <a href="#questions" className="btn btn-quiet btn-sm">Questions</a>
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <button type="button" onClick={onSignIn} className="btn btn-quiet btn-sm">
              Se connecter
            </button>
            <button type="button" onClick={() => onSignUp()} className="btn btn-primary btn-sm max-sm:!hidden">
              Commencer
            </button>
          </div>
        </div>
      </header>

      <main id="haut">
        <section className="mx-auto grid max-w-[84rem] items-center gap-x-6 gap-y-10 px-4 pt-10 pb-16 sm:px-8 lg:min-h-[calc(100dvh-65px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:py-8">
          <div>
            <h1 className="title text-[2.7rem] sm:text-6xl">Chaque permis de construire de France, à portée de question.</h1>
            <p className="mt-6 max-w-[32rem] text-lg leading-8 text-pretty text-muted">
              Demandez en français. analyseFR interroge la base officielle, trie les résultats et vous rend un Excel, un rapport ou un courrier.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={() => onSignUp()} className="btn btn-primary min-h-12 px-6 text-base">
                Commencer gratuitement
              </button>
              <button type="button" onClick={onWorkspace} className="btn btn-ghost min-h-12 px-6 text-base">
                Essayer sans compte
              </button>
            </div>
            <p className="mt-4 text-sm text-muted">10 messages par jour offerts, sans carte bancaire.</p>
          </div>
          <figure>
            <CarteFrance active={dep} onHover={setDep} className="w-full" />
            <figcaption className="mt-3 text-center text-xs text-muted">
              Permis créant des logements, janvier à octobre {annee}. Source : Sitadel, édition de {CARTE.edition}.
            </figcaption>
          </figure>
        </section>

        <section id="fonctionnement" className="scroll-mt-16 border-t border-line bg-panel">
          <div className="mx-auto grid max-w-[84rem] items-center gap-12 px-4 py-20 sm:px-8 lg:grid-cols-2">
            <div>
              <h2 className="title text-3xl sm:text-4xl">De la question au fichier</h2>
              <ol className="mt-8">
                {STEPS.map(([t, d], k) => (
                  <li key={t} className="flex gap-5 border-t border-line py-5">
                    <span className="font-display text-2xl leading-7 font-medium text-accent tabular-nums">{k + 1}</span>
                    <div>
                      <h3 className="font-display text-xl leading-7 font-medium text-white">{t}</h3>
                      <p className="mt-1 leading-7 text-muted">{d}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <DemoWindow />
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto grid max-w-[84rem] gap-x-16 gap-y-12 px-4 py-20 sm:px-8 lg:grid-cols-2">
            <div>
              <h2 className="title text-3xl sm:text-4xl">{fmtInt(CARTE.total)} permis en {annee}, département par département</h2>
              <dl className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
                {FEATURES.map(([t, d]) => (
                  <div key={t}>
                    <dt className="font-medium text-white">{t}</dt>
                    <dd className="mt-1.5 text-sm leading-6 text-muted">{d}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="card min-w-0 p-2">
              <h3 className="px-3 pt-3 pb-2 font-display text-lg font-medium text-white">Départements les plus actifs</h3>
              <DepRanking count={8} active={dep} onHover={setDep} />
            </div>
          </div>
        </section>

        <section id="tarifs" className="scroll-mt-16 border-t border-line bg-panel">
          <div className="mx-auto max-w-[84rem] px-4 py-20 sm:px-8">
            <h2 className="title text-3xl sm:text-4xl">Tarifs</h2>
            <p className="mt-3 max-w-xl text-muted">Commencez gratuitement, passez à Pro ou Max quand vous en avez besoin. Sans engagement, prix TTC.</p>
            <div className="mt-8">
              <PricingCards onChoose={onSignUp} />
            </div>
          </div>
        </section>

        <section id="questions" className="scroll-mt-16 border-t border-line">
          <div className="mx-auto grid max-w-[84rem] gap-8 px-4 py-20 sm:px-8 lg:grid-cols-[1fr_2fr]">
            <h2 className="title text-3xl sm:text-4xl">Questions fréquentes</h2>
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map(([q, r]) => (
                <details key={q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-white">
                    {q}
                    <Icon name="plus" className="size-5 text-muted transition-transform group-open:rotate-45" />
                  </summary>
                  <p className="max-w-2xl pb-5 text-sm leading-6 text-muted">{r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[84rem] flex-wrap justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted sm:px-8">
          <LegalLinks className="w-full" />
          <span>tamim k. · 2026</span>
          <span>Données : base Sitadel, ministère de la Transition écologique.</span>
        </div>
      </footer>
    </div>
  );
}
