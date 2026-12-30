import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from './auth';
import { LEGAL_PRET, VERSION_CGV } from './editeur';

export type Plan = 'free' | 'pro' | 'max';
export type Feature = 'fetch' | 'depts' | 'docs';

export const PLANS: Record<Plan, { name: string; price: number; messages: number; tagline: string; perks: string[] }> = {
  free: {
    name: 'Gratuit',
    price: 0,
    messages: 10,
    tagline: 'Pour découvrir',
    perks: ['10 messages par jour à l’assistant', 'Espace de travail : filtrez vos fichiers sur votre appareil', 'Analyse des fichiers joints', 'Historique des conversations'],
  },
  pro: {
    name: 'Pro',
    price: 5,
    messages: 100,
    tagline: 'Pour prospecter chaque semaine',
    perks: ['100 messages par jour', 'Récupération automatique des permis officiels par commune', 'Téléchargements Excel, PDF et Word', 'Tout ce que contient Gratuit'],
  },
  max: {
    name: 'Max',
    price: 15,
    messages: 1000,
    tagline: 'Pour couvrir tout un territoire',
    perks: ['Messages illimités (usage raisonnable)', 'Départements entiers en une demande', 'Plusieurs communes à la fois', 'Tout ce que contient Pro'],
  },
};

/** Fonctionnalités par formule. */
const FEATURES: Record<Feature, Plan[]> = { fetch: ['pro', 'max'], docs: ['pro', 'max'], depts: ['max'] };
export const allows = (plan: Plan, f: Feature) => FEATURES[f].includes(plan);
export const minPlanFor = (f: Feature): Plan => FEATURES[f][0];

export const FEATURE_TEXT: Record<Feature, string> = {
  fetch: 'La récupération automatique des permis officiels est incluse dans les formules Pro et Max.',
  depts: 'Les départements entiers et les demandes de plusieurs communes sont inclus dans la formule Max.',
  docs: 'Les téléchargements Excel, PDF et Word sont inclus dans les formules Pro et Max.',
};

export interface Status {
  plan: Plan;
  gift: Plan | null;
  subscription: { plan: Plan; status: string; current_period_end: string | null; cancel_at_period_end?: boolean } | null;
  used_today: number;
  is_admin: boolean;
  /** Script SQL des abonnements pas encore exécuté dans Supabase. */
  setupMissing?: boolean;
}

const FREE: Status = { plan: 'free', gift: null, subscription: null, used_today: 0, is_admin: false };

/** Abonnement payé en cours (un essai de paiement abandonné ne compte pas). */
export const hasOpenSubscription = (s: Status) => ['active', 'trialing', 'past_due', 'unpaid', 'paused'].includes(s.subscription?.status ?? '');

/** Phrase décrivant l'abonnement : « renouvelé le… », « se termine le… », « paiement en attente ». */
export function subscriptionLine(s: Status): string {
  const sub = s.subscription;
  if (s.gift && s.plan === s.gift) return `Formule ${PLANS[s.gift].name} offerte.`;
  if (!sub || !hasOpenSubscription(s)) return s.plan === 'free' ? 'Formule gratuite, sans engagement.' : '';
  if (sub.status === 'past_due' || sub.status === 'unpaid') return 'Le dernier paiement a échoué : mettez à jour votre carte dans l’espace client.';
  const end = sub.current_period_end ? new Date(sub.current_period_end).toLocaleDateString('fr-FR') : null;
  if (!end) return `Abonnement ${PLANS[sub.plan].name} en cours.`;
  return sub.cancel_at_period_end ? `Abonnement ${PLANS[sub.plan].name} résilié : il se termine le ${end}.` : `Abonnement ${PLANS[sub.plan].name}, renouvelé le ${end}.`;
}

/** État du compte ; null si le serveur n'a pas pu répondre (on garde alors l'état connu). */
async function fetchStatus(): Promise<Status | null> {
  if (!supabase) return FREE;
  const { data, error } = await supabase.rpc('my_status');
  if (error) return error.code === 'PGRST202' || /could not find the function/i.test(error.message) ? { ...FREE, setupMissing: true } : null;
  const s = data as Status;
  return { ...FREE, ...s, plan: (['free', 'pro', 'max'].includes(s?.plan) ? s.plan : 'free') as Plan };
}

/* ------------------------------------------------------------ Paiement (fonctions Supabase) */

async function callFunction(name: string, body: unknown): Promise<{ url?: string; error?: string; code?: string; status?: string | null }> {
  if (!supabase) return { error: "La connexion n'est pas activée sur ce site." };
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'Connectez-vous d’abord.' };
  try {
    const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '' },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404 && !j.error) return { code: 'not_configured' }; // fonction pas encore déployée
    return r.ok ? j : { error: j.error, code: j.code };
  } catch {
    return { error: 'Impossible de joindre le service de paiement. Vérifiez votre connexion.' };
  }
}

const returnUrl = () => window.location.href.split(/[?#]/)[0];
export const startCheckout = (plan: 'pro' | 'max') => callFunction('stripe-checkout', { plan, ...(LEGAL_PRET ? { cgv: VERSION_CGV } : {}), returnUrl: returnUrl() });
export interface Withdrawal {
  open?: boolean;
  done?: boolean;
  plan?: 'pro' | 'max';
  email?: string;
  reference?: string;
  since?: string;
  until?: string;
  at?: string;
  refunded?: number;
  error?: string;
}
/** Rétractation dans les 14 jours : état, puis confirmation (remboursement et arrêt immédiat). */
export const withdrawal = (action: 'etat' | 'confirmer') => callFunction('stripe-retractation', { action }) as Promise<Withdrawal>;
/** Relit l'abonnement chez Stripe (au retour du paiement, sans attendre la notification automatique). */
export const syncSubscription = () => callFunction('stripe-checkout', { action: 'sync' });
export const openPortal = () => callFunction('stripe-portal', { returnUrl: returnUrl() });

/* ------------------------------------------------------------ Contexte partagé */

interface PlanCtx {
  status: Status;
  plan: Plan;
  can: (f: Feature) => boolean;
  /** true si autorisé ; sinon ouvre la fenêtre des formules avec l'explication. */
  need: (f: Feature) => boolean;
  openPricing: (reason?: string) => void;
  refresh: () => Promise<Status | null>;
}

const Ctx = createContext<PlanCtx>({
  status: FREE,
  plan: 'free',
  can: () => true,
  need: () => true,
  openPricing: () => {},
  refresh: async () => null,
});

export function PlanProvider({
  userId,
  children,
  onOpenPricing,
  checkoutDone,
  onCheckoutSettled,
}: {
  /** Vrai au retour d'un paiement Stripe réussi. */
  checkoutDone: boolean;
  /** Formule activée, ou null si l'activation tarde. */
  onCheckoutSettled: (plan: Plan | null) => void;
  userId: string | null;
  children: ReactNode;
  onOpenPricing: (reason?: string) => void;
}) {
  const [status, setStatus] = useState<Status>(FREE);
  const current = useRef(userId);
  current.current = userId;
  const refresh = useCallback(async () => {
    if (!userId) return null;
    const s = await fetchStatus();
    if (s && current.current === userId) setStatus(s); // réponse périmée après un changement de compte : ignorée
    return s;
  }, [userId]);
  useEffect(() => {
    setStatus(FREE);
    refresh();
  }, [refresh]);

  // Retour du paiement : on attend que l'abonnement soit réellement actif avant de le dire.
  useEffect(() => {
    if (!checkoutDone || !userId) return;
    let alive = true;
    (async () => {
      for (let i = 0; i < 8 && alive; i++) {
        await syncSubscription();
        const s = await refresh();
        if (!alive) return;
        if (s?.subscription && ['active', 'trialing'].includes(s.subscription.status)) return onCheckoutSettled(s.subscription.plan);
        await new Promise((r) => setTimeout(r, 2500));
      }
      if (alive) onCheckoutSettled(null);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutDone, userId, refresh]);

  const can = (f: Feature) => allows(status.plan, f);
  const need = (f: Feature) => {
    if (can(f)) return true;
    onOpenPricing(FEATURE_TEXT[f]);
    return false;
  };
  return <Ctx.Provider value={{ status, plan: status.plan, can, need, openPricing: onOpenPricing, refresh }}>{children}</Ctx.Provider>;
}

export const usePlan = () => useContext(Ctx);
