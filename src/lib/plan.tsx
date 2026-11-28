import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './auth';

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
  subscription: { plan: Plan; status: string; current_period_end: string | null } | null;
  used_today: number;
  is_admin: boolean;
  /** Script SQL des abonnements pas encore exécuté dans Supabase. */
  setupMissing?: boolean;
}

const FREE: Status = { plan: 'free', gift: null, subscription: null, used_today: 0, is_admin: false };

async function fetchStatus(): Promise<Status> {
  if (!supabase) return FREE;
  const { data, error } = await supabase.rpc('my_status');
  if (error) return { ...FREE, setupMissing: true };
  const s = data as Status;
  return { ...FREE, ...s, plan: (['free', 'pro', 'max'].includes(s?.plan) ? s.plan : 'free') as Plan };
}

/* ------------------------------------------------------------ Paiement (fonctions Supabase) */

async function callFunction(name: string, body: unknown): Promise<{ url?: string; error?: string; code?: string }> {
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
export const startCheckout = (plan: 'pro' | 'max') => callFunction('stripe-checkout', { plan, returnUrl: returnUrl() });
export const openPortal = () => callFunction('stripe-portal', { returnUrl: returnUrl() });

/* ------------------------------------------------------------ Contexte partagé */

interface PlanCtx {
  status: Status;
  plan: Plan;
  can: (f: Feature) => boolean;
  /** true si autorisé ; sinon ouvre la fenêtre des formules avec l'explication. */
  need: (f: Feature) => boolean;
  openPricing: (reason?: string) => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<PlanCtx>({
  status: FREE,
  plan: 'free',
  can: () => true,
  need: () => true,
  openPricing: () => {},
  refresh: async () => {},
});

export function PlanProvider({
  userId,
  children,
  onOpenPricing,
}: {
  userId: string | null;
  children: ReactNode;
  onOpenPricing: (reason?: string) => void;
}) {
  const [status, setStatus] = useState<Status>(FREE);
  const refresh = useCallback(async () => {
    setStatus(userId ? await fetchStatus() : FREE);
  }, [userId]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const can = (f: Feature) => allows(status.plan, f);
  const need = (f: Feature) => {
    if (can(f)) return true;
    onOpenPricing(FEATURE_TEXT[f]);
    return false;
  };
  return <Ctx.Provider value={{ status, plan: status.plan, can, need, openPricing: onOpenPricing, refresh }}>{children}</Ctx.Provider>;
}

export const usePlan = () => useContext(Ctx);
