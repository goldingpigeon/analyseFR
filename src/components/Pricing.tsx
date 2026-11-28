import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { openPortal, PLANS, startCheckout, usePlan, type Plan } from '../lib/plan';
import { fmtDate } from '../lib/fr';

const ORDER: Plan[] = ['free', 'pro', 'max'];

/** Les trois formules côte à côte. `onChoose` reçoit la formule cliquée. */
export function PricingCards({
  current,
  onChoose,
  busy,
}: {
  current?: Plan;
  onChoose: (p: Plan) => void;
  busy?: Plan | null;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {ORDER.map((p, i) => {
        const info = PLANS[p];
        const featured = p === 'pro';
        const isCurrent = current === p;
        return (
          <motion.div
            key={p}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ duration: 0.5, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
            className={`relative flex flex-col rounded-3xl border p-6 ${
              featured ? 'border-white/60 bg-white/[0.06] shadow-[0_30px_90px_-40px_rgba(255,255,255,0.35)]' : 'border-white/15 bg-white/[0.02]'
            }`}
          >
            {featured && (
              <span className="absolute -top-3 left-6 rounded-full bg-white px-3 py-1 text-[11px] font-semibold tracking-wide text-black">Le plus choisi</span>
            )}
            <p className="text-sm text-mist">{info.tagline}</p>
            <h3 className="mt-1 font-display text-2xl font-medium text-white">{info.name}</h3>
            <p className="mt-4 flex items-baseline gap-1 text-white">
              <span className="font-display text-5xl font-medium tracking-tight">{info.price} €</span>
              <span className="text-sm text-mist">/ mois</span>
            </p>
            <ul className="mt-6 flex-1 space-y-2.5 text-sm text-foam">
              {info.perks.map((perk) => (
                <li key={perk} className="flex gap-2.5">
                  <span aria-hidden className="mt-0.5 text-white">✓</span>
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={isCurrent || busy === p}
              onClick={() => onChoose(p)}
              className={`mt-7 w-full rounded-full px-5 py-3 text-sm font-semibold transition disabled:cursor-default ${
                isCurrent
                  ? 'border border-white/25 text-mist'
                  : featured
                    ? 'bg-white text-black hover:bg-white/85'
                    : 'border border-white/25 text-white hover:border-white/60 hover:bg-white/5'
              }`}
            >
              {isCurrent ? 'Votre formule' : busy === p ? 'Redirection…' : p === 'free' ? 'Commencer gratuitement' : `Choisir ${info.name}`}
            </button>
          </motion.div>
        );
      })}
    </div>
  );
}

/** Fenêtre « Mon abonnement » dans l'application. */
export function PricingModal({ open, reason, onClose }: { open: boolean; reason?: string; onClose: () => void }) {
  const { status, plan, refresh } = usePlan();
  const [busy, setBusy] = useState<Plan | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const choose = async (p: Plan) => {
    if (p === 'free') return onClose();
    setMsg(null);
    setBusy(p);
    const r = await startCheckout(p);
    setBusy(null);
    if (r.url) window.location.href = r.url;
    else if (r.code === 'not_configured') setMsg('Les paiements en ligne arrivent bientôt. Revenez d’ici peu pour passer à ' + PLANS[p].name + '.');
    else setMsg(r.error ?? 'Le paiement n’a pas pu démarrer.');
  };

  const manage = async () => {
    setMsg(null);
    const r = await openPortal();
    if (r.url) window.location.href = r.url;
    else setMsg(r.code === 'not_configured' ? 'Les paiements en ligne arrivent bientôt.' : r.error ?? 'Impossible d’ouvrir l’espace client.');
  };

  const sub = status.subscription;
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-40 overflow-y-auto bg-black/80 p-4 backdrop-blur-sm sm:p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
          onAnimationComplete={() => refresh()}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="pricing-title"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="mx-auto max-w-5xl rounded-3xl border border-white/15 bg-[#0d0d0d] p-6 sm:p-9"
          >
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs tracking-[0.18em] text-mist uppercase">Mon abonnement</p>
                <h2 id="pricing-title" className="mt-2 font-display text-3xl text-white">
                  Formule actuelle : {PLANS[plan].name}
                </h2>
                <p className="mt-2 text-sm text-mist">
                  {status.gift
                    ? `Formule ${PLANS[status.gift].name} offerte.`
                    : sub && plan !== 'free'
                      ? `Abonnement ${PLANS[sub.plan].name}${sub.current_period_end ? `, renouvelé le ${fmtDate(Number(sub.current_period_end.slice(0, 10).replace(/-/g, '')))}` : ''}.`
                      : 'Passez à Pro ou Max quand vous voulez, sans engagement.'}{' '}
                  Messages aujourd’hui : {status.used_today} / {plan === 'max' ? 'illimité' : PLANS[plan].messages}.
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-full border border-white/15 px-3 py-1.5 text-mist hover:text-white">
                ✕
              </button>
            </div>
            {reason && <p className="mb-5 rounded-2xl border border-white/20 bg-white/[0.05] px-4 py-3 text-sm text-white">{reason}</p>}
            <PricingCards current={plan} onChoose={choose} busy={busy} />
            {msg && <p role="status" className="mt-5 rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm text-white">{msg}</p>}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-mist">
              <span>Prix TTC, sans engagement : résiliable à tout moment depuis l’espace client.</span>
              {sub && (
                <button type="button" onClick={manage} className="text-white underline decoration-white/30 underline-offset-4">
                  Gérer mon abonnement (factures, changement, résiliation)
                </button>
              )}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Petit badge « Pro » / « Max » sur un bouton réservé. */
export function PlanBadge({ plan }: { plan: Plan }) {
  return <span className="ml-1.5 rounded-full bg-white/90 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-black uppercase">{PLANS[plan].name}</span>;
}
