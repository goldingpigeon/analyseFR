import { LEGAL_PRET } from '../lib/editeur';
import { useEffect, useState } from 'react';
import { hasOpenSubscription, openPortal, PLANS, startCheckout, subscriptionLine, usePlan, type Plan } from '../lib/plan';
import { CloseButton, Modal } from './Modal';
import { Icon } from './Icon';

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
      {ORDER.map((p) => {
        const info = PLANS[p];
        const featured = p === 'pro';
        const isCurrent = current === p;
        const label = isCurrent
          ? 'Votre formule'
          : busy === p
            ? 'Redirection…'
            : p === 'free'
              ? current ? 'Revenir à Gratuit' : 'Commencer gratuitement'
              : `Choisir ${info.name}`;
        return (
          <div key={p} className={`flex flex-col rounded-2xl border p-6 ${featured ? 'border-accent/70 bg-accent/[0.05]' : 'border-line bg-raised/60'}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-medium text-white">{info.name}</h3>
              {featured && <span className="rounded-md bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">Recommandé</span>}
            </div>
            <p className="mt-1 text-sm text-muted">{info.tagline}</p>
            <p className="mt-5 flex items-baseline gap-1.5 text-white">
              <span className="font-display text-4xl font-semibold tracking-tight">{info.price} €</span>
              <span className="text-sm text-muted">par mois</span>
            </p>
            <ul className="mt-5 flex-1 space-y-2.5 text-sm leading-5 text-fg">
              {info.perks.map((perk) => (
                <li key={perk} className="flex gap-2.5">
                  <Icon name="check" className="mt-0.5 size-4 text-accent" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
            <button type="button" disabled={isCurrent || !!busy} onClick={() => onChoose(p)} className={`btn mt-6 w-full ${featured && !isCurrent ? 'btn-primary' : 'btn-ghost'}`}>
              {label}
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Fenêtre « Mon abonnement » dans l'application. */
export function PricingModal({
  open,
  reason,
  onClose,
  signedIn,
  onNeedAccount,
}: {
  open: boolean;
  reason?: string;
  onClose: () => void;
  signedIn: boolean;
  /** Formule choisie sans être connecté : on crée d'abord un compte. */
  onNeedAccount: (p: Plan) => void;
}) {
  const { status, plan, refresh } = usePlan();
  const [busy, setBusy] = useState<Plan | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const subscribed = hasOpenSubscription(status);

  useEffect(() => {
    if (!open) return;
    setMsg(null);
    setBusy(null);
    refresh();
    // bouton « Précédent » depuis Stripe : la page revient telle quelle, on la débloque
    const back = (e: PageTransitionEvent) => e.persisted && (setBusy(null), refresh());
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, [open, refresh]);

  /** Redirige vers Stripe, ou explique pourquoi ce n'est pas possible. */
  const go = async (p: Plan, call: ReturnType<typeof openPortal>) => {
    setMsg(null);
    setBusy(p);
    const r = await call;
    if (r.url) {
      window.location.href = r.url; // « Redirection… » reste affiché jusqu'au départ
      return;
    }
    setBusy(null);
    setMsg(r.code === 'not_configured' ? 'Les paiements en ligne arrivent bientôt.' : r.error ?? 'Stripe n’a pas pu s’ouvrir. Réessayez dans un instant.');
  };

  const choose = (p: Plan) => {
    if (!signedIn) return onNeedAccount(p);
    if (p === 'free') return subscribed ? go(p, openPortal()) : onClose();
    if (LEGAL_PRET && !subscribed && !accepted) {
      setMsg('Cochez la case ci-dessus pour accepter les conditions de vente, puis choisissez votre formule.');
      return;
    }
    return go(p, startCheckout(p));
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="pricing-title" className="max-w-5xl p-5 sm:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h2 id="pricing-title" className="font-display text-2xl font-medium text-white">
            {signedIn ? 'Mon abonnement' : 'Choisissez votre formule'}
          </h2>
          <p className="mt-1.5 text-sm text-muted">
            {signedIn ? subscriptionLine(status) : 'Commencez gratuitement, changez quand vous voulez.'}
            {signedIn && !status.setupMissing && ` ${Math.min(status.used_today, PLANS[plan].messages)} ${plan === 'max' ? 'messages envoyés' : `messages sur ${PLANS[plan].messages} utilisés`} aujourd’hui.`}
          </p>
        </div>
        <CloseButton onClick={onClose} />
      </div>
      {reason && <p className="note mb-5">{reason}</p>}
      <PricingCards current={signedIn ? plan : undefined} onChoose={choose} busy={busy} />
      {LEGAL_PRET && signedIn && !subscribed && (
        <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm leading-6 text-fg">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => {
              setAccepted(e.target.checked);
              setMsg(null);
            }}
            className="mt-1 size-4 shrink-0 accent-action"
          />
          <span>
            J’accepte les{' '}
            <a href="?page=cgv" target="_blank" rel="noopener" className="text-accent underline underline-offset-4">
              conditions générales de vente
            </a>{' '}
            et je demande que le service commence tout de suite. Je garde mon droit de changer d’avis pendant 14 jours.
          </span>
        </label>
      )}
      {msg && <p role="alert" className="alert mt-5">{msg}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <span className="flex items-center gap-2">
          <Icon name="lock" /> Paiement sécurisé par Stripe. Prix TTC, sans engagement.
        </span>
        {subscribed && (
          <button type="button" disabled={!!busy} onClick={() => go(plan, openPortal())} className="btn btn-ghost btn-sm">
            Factures et résiliation
          </button>
        )}
      </div>
    </Modal>
  );
}

/** Petit badge « Pro » / « Max » sur un bouton réservé. */
export function PlanBadge({ plan }: { plan: Plan }) {
  return <span className="rounded border border-current px-1 py-px text-[10px] leading-3 font-semibold opacity-80">{PLANS[plan].name}</span>;
}
