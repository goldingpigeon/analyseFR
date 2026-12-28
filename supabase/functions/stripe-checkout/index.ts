// Démarre un paiement Stripe (abonnement Pro ou Max) et renvoie l'adresse de la page de paiement.
// Avec { action: 'sync' } : relit l'abonnement chez Stripe (au retour du paiement, sans attendre le webhook).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2';
import { admin, CORS, getUser, json, safeReturnUrl } from '../_shared/common.ts';
import { planForPrice, portalConfig, priceFor, type Stripe, stripe } from '../_shared/stripe.ts';
import { isMissing, OPEN, syncCustomer, willCancel } from '../_shared/subscription.ts';

const NOT_READY = { code: 'not_configured', error: 'Les paiements ne sont pas encore disponibles.' };

async function savedCustomer(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await db.from('subscriptions').select('stripe_customer_id').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.stripe_customer_id ?? null;
}

/** Client Stripe de l'utilisateur : un seul par compte, créé avant le premier paiement. */
async function customerFor(s: Stripe, db: SupabaseClient, user: { id: string; email: string }, plan: string): Promise<string> {
  const saved = await savedCustomer(db, user.id);
  if (saved) {
    try {
      const c = await s.customers.retrieve(saved);
      if (!c.deleted) return saved;
    } catch (e) {
      if (!isMissing(e)) throw e; // introuvable : par ex. créé avec la clé de test, on en crée un nouveau
    }
  }
  const created = await s.customers.create(
    { email: user.email || undefined, metadata: { user_id: user.id } },
    { idempotencyKey: `client-${user.id}-${saved ?? 'premier'}` }, // double clic : un seul client
  );
  const { error } = await db.from('subscriptions').upsert({
    user_id: user.id, plan, status: 'incomplete', stripe_customer_id: created.id,
    stripe_subscription_id: null, current_period_end: null, updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return created.id;
}

/** Espace client, ouvert si possible directement sur la confirmation du changement de formule. */
async function portalUrl(s: Stripe, customer: string, sub: Stripe.Subscription, price: string, returnUrl: string): Promise<string> {
  const base = { customer, return_url: returnUrl, locale: 'fr' as const, ...portalConfig() };
  const item = sub.items.data[0];
  if (item && item.price.id !== price && !willCancel(sub) && ['active', 'trialing'].includes(sub.status)) {
    try {
      const p = await s.billingPortal.sessions.create({
        ...base,
        flow_data: {
          type: 'subscription_update_confirm',
          subscription_update_confirm: { subscription: sub.id, items: [{ id: item.id, price, quantity: 1 }] },
          after_completion: { type: 'redirect', redirect: { return_url: `${returnUrl}?abonnement=modifie` } },
        },
      });
      return p.url;
    } catch (e) {
      console.error('Changement direct indisponible (à activer dans le portail client Stripe)', e);
    }
  }
  return (await s.billingPortal.sessions.create(base)).url;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  try {
    const user = await getUser(req);
    if (!user) return json(401, { error: 'Connectez-vous pour vous abonner.' });
    const body = await req.json().catch(() => ({}));
    const s = stripe();
    const db = admin();
    if (!s || !db) return json(503, NOT_READY);

    if (body?.action === 'sync') {
      const customer = await savedCustomer(db, user.id);
      const sub = customer ? await syncCustomer(s, db, customer, user.id) : null;
      return json(200, { status: sub?.status ?? null });
    }

    const plan = body?.plan === 'max' ? 'max' : body?.plan === 'pro' ? 'pro' : null;
    if (!plan) return json(400, { error: 'Formule inconnue.' });
    const price = priceFor(plan);
    if (!price) return json(503, NOT_READY);

    const returnUrl = safeReturnUrl(body?.returnUrl);
    const customer = await customerFor(s, db, user, plan);

    // Déjà abonné (vérifié chez Stripe) : jamais de deuxième abonnement, on passe par l'espace client.
    const current = await syncCustomer(s, db, customer, user.id);
    if (current && OPEN.includes(current.status)) {
      return json(200, { url: await portalUrl(s, customer, current, price, returnUrl), current: planForPrice(current.items.data[0]?.price.id) });
    }

    // Une page de paiement restée ouverte dans un autre onglet ne doit pas pouvoir être payée en plus.
    const open = await s.checkout.sessions.list({ customer, status: 'open', limit: 10 });
    await Promise.all(open.data.map((o) => s.checkout.sessions.expire(o.id).catch(() => null)));

    // version des conditions de vente acceptées, gardée avec l'abonnement
    const cgv: Record<string, string> = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.cgv)) ? { cgv: String(body.cgv) } : {};
    const session = await s.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      customer,
      client_reference_id: user.id,
      metadata: { user_id: user.id, plan },
      subscription_data: { metadata: { user_id: user.id, plan, ...cgv } },
      allow_promotion_codes: true,
      locale: 'fr',
      success_url: `${returnUrl}?abonnement=succes`,
      cancel_url: `${returnUrl}?abonnement=annule`,
    });
    return json(200, { url: session.url });
  } catch (e) {
    console.error(e);
    return json(500, { error: `Le paiement n'a pas pu démarrer (${(e as Error).message ?? e}).` });
  }
});
