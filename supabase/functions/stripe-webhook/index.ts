// Reçoit les événements Stripe (paiement réussi, abonnement modifié ou résilié) et met à jour la formule de l'utilisateur.
// Adresse à déclarer dans Stripe → Développeurs → Webhooks : https://<projet>.supabase.co/functions/v1/stripe-webhook
import { admin, clean, json } from '../_shared/common.ts';
import { planForPrice, Stripe, stripe } from '../_shared/stripe.ts';

type Sub = Stripe.Subscription;

/** Fin de la période payée (selon la version de l'API Stripe, au niveau de l'abonnement ou de ses lignes). */
function periodEnd(sub: Sub): string | null {
  const s = sub as unknown as { current_period_end?: number; items?: { data?: { current_period_end?: number }[] } };
  const t = s.current_period_end ?? s.items?.data?.[0]?.current_period_end;
  return t ? new Date(t * 1000).toISOString() : null;
}

async function save(sub: Sub, userIdHint?: string | null) {
  const db = admin();
  if (!db) throw new Error('clé service Supabase absente');
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
  let userId = userIdHint || sub.metadata?.user_id || null;
  if (!userId) {
    const { data } = await db.from('subscriptions').select('user_id').eq('stripe_customer_id', customer).maybeSingle();
    userId = data?.user_id ?? null;
  }
  if (!userId) {
    console.error('Abonnement sans utilisateur associé', sub.id);
    return;
  }
  const plan = planForPrice(sub.items?.data?.[0]?.price?.id) ?? (sub.metadata?.plan === 'max' ? 'max' : 'pro');
  const { error } = await db.from('subscriptions').upsert({
    user_id: userId,
    plan,
    status: sub.status,
    stripe_customer_id: customer,
    stripe_subscription_id: sub.id,
    current_period_end: periodEnd(sub),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  const s = stripe();
  const secret = clean(Deno.env.get('STRIPE_WEBHOOK_SECRET'));
  if (!s || !secret) return json(503, { error: 'Stripe non configuré.' });

  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await s.webhooks.constructEventAsync(body, req.headers.get('stripe-signature') ?? '', secret, undefined, Stripe.createSubtleCryptoProvider());
  } catch (e) {
    console.error('Signature invalide', e);
    return json(400, { error: 'Signature invalide.' });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === 'subscription' && session.subscription) {
          const id = typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
          await save(await s.subscriptions.retrieve(id), session.client_reference_id ?? session.metadata?.user_id);
        }
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await save(event.data.object as Sub);
        break;
    }
    return json(200, { received: true });
  } catch (e) {
    console.error(e);
    return json(500, { error: (e as Error).message }); // Stripe réessaiera
  }
});
