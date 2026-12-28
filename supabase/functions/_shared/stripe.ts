// Stripe : configuration lue dans les secrets Supabase.
//   STRIPE_SECRET_KEY      clé secrète (sk_live_… ou sk_test_…)
//   STRIPE_WEBHOOK_SECRET  secret du webhook (whsec_…)
//   STRIPE_PRICE_PRO       identifiant du prix Pro (price_…)
//   STRIPE_PRICE_MAX       identifiant du prix Max (price_…)
import Stripe from 'npm:stripe@23.2.0';
import { clean } from './common.ts';

export function stripe(): Stripe | null {
  const key = clean(Deno.env.get('STRIPE_SECRET_KEY'));
  return key ? new Stripe(key, { httpClient: Stripe.createFetchHttpClient() }) : null;
}

export const priceFor = (plan: 'pro' | 'max') => clean(Deno.env.get(plan === 'pro' ? 'STRIPE_PRICE_PRO' : 'STRIPE_PRICE_MAX'));

export function planForPrice(priceId: string | undefined | null): 'pro' | 'max' | null {
  if (!priceId) return null;
  if (priceId === priceFor('max')) return 'max';
  if (priceId === priceFor('pro')) return 'pro';
  return null;
}

export { Stripe };

/** Réglages de l'espace client créés par le workflow « Configurer Stripe » (sinon, ceux par défaut du compte). */
export const portalConfig = () => {
  const id = clean(Deno.env.get('STRIPE_PORTAL_CONFIG'));
  return id ? { configuration: id } : {};
};
