// Synchronisation Stripe → table « subscriptions ».
// On relit toujours l'état réel chez Stripe au lieu de croire le contenu d'un événement :
// les événements peuvent arriver en retard, en double ou dans le désordre.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2';
import { planForPrice, type Stripe } from './stripe.ts';

type Sub = Stripe.Subscription;

/** Abonnements encore ouverts chez Stripe (on ne doit pas en créer un deuxième). */
export const OPEN = ['active', 'trialing', 'past_due', 'unpaid', 'paused'];
const RANK: Record<string, number> = { active: 3, trialing: 3, past_due: 2, unpaid: 1, paused: 1 };

export const isMissing = (e: unknown) => (e as { code?: string })?.code === 'resource_missing';

/** Fin de la période payée (selon la version de l'API Stripe : sur l'abonnement ou sur ses lignes). */
function periodEnd(sub: Sub): string | null {
  const s = sub as unknown as { current_period_end?: number; items?: { data?: { current_period_end?: number }[] } };
  const t = s.current_period_end ?? s.items?.data?.[0]?.current_period_end;
  return t ? new Date(t * 1000).toISOString() : null;
}

/** Résiliation programmée : Stripe utilise l'un ou l'autre de ces champs selon le type d'abonnement. */
export const willCancel = (sub: Sub) => sub.cancel_at_period_end || sub.cancel_at != null;

/** L'abonnement qui compte pour ce client : un actif d'abord, sinon le plus récent. */
export function pickSubscription(subs: Sub[]): Sub | null {
  return [...subs].sort((a, b) => (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0) || b.created - a.created)[0] ?? null;
}

/** Relit les abonnements du client chez Stripe et enregistre celui qui compte. Renvoie cet abonnement. */
export async function syncCustomer(s: Stripe, db: SupabaseClient, customer: string, userIdHint?: string | null): Promise<Sub | null> {
  let sub: Sub | null;
  try {
    sub = pickSubscription((await s.subscriptions.list({ customer, status: 'all', limit: 100 })).data);
  } catch (e) {
    if (isMissing(e)) return null; // client supprimé, ou créé avec une autre clé (test / réelle)
    throw e;
  }
  if (!sub) return null;

  let userId = userIdHint || sub.metadata?.user_id || null;
  if (!userId) {
    const { data, error } = await db.from('subscriptions').select('user_id').eq('stripe_customer_id', customer).maybeSingle();
    if (error) throw new Error(error.message);
    userId = data?.user_id ?? null;
  }
  if (!userId) {
    console.error('Abonnement sans utilisateur associé', sub.id);
    return sub;
  }

  const row = {
    user_id: userId,
    plan: planForPrice(sub.items?.data?.[0]?.price?.id) ?? (sub.metadata?.plan === 'max' ? 'max' : 'pro'),
    status: sub.status,
    stripe_customer_id: customer,
    stripe_subscription_id: sub.id,
    current_period_end: periodEnd(sub),
    updated_at: new Date().toISOString(),
  };
  let { error } = await db.from('subscriptions').upsert({ ...row, cancel_at_period_end: willCancel(sub) });
  // Script SQL « corrections » pas encore exécuté : on enregistre sans la colonne de résiliation.
  if (error && /cancel_at_period_end/.test(error.message)) ({ error } = await db.from('subscriptions').upsert(row));
  if (error?.code === '23503') {
    console.error('Compte supprimé : abonnement ignoré', sub.id);
    return sub;
  }
  if (error) throw new Error(error.message);
  return sub;
}
