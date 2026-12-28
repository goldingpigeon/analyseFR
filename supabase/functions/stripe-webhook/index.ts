// Reçoit les événements Stripe (paiement réussi, abonnement modifié ou résilié) et met à jour la formule de l'utilisateur.
// Adresse à déclarer dans Stripe → Développeurs → Webhooks : https://<projet>.supabase.co/functions/v1/stripe-webhook
import { admin, clean, json } from '../_shared/common.ts';
import { Stripe, stripe } from '../_shared/stripe.ts';
import { syncCustomer } from '../_shared/subscription.ts';

const idOf = (x: string | { id: string } | null) => (typeof x === 'string' ? x : x?.id ?? null);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  const s = stripe();
  const db = admin();
  const secret = clean(Deno.env.get('STRIPE_WEBHOOK_SECRET'));
  if (!s || !db || !secret) return json(503, { error: 'Stripe non configuré.' });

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
        const session = event.data.object;
        const customer = idOf(session.customer);
        if (session.mode === 'subscription' && customer) {
          await syncCustomer(s, db, customer, session.client_reference_id ?? session.metadata?.user_id);
        }
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await syncCustomer(s, db, idOf(event.data.object.customer)!);
        break;
    }
    return json(200, { received: true });
  } catch (e) {
    console.error(e);
    return json(500, { error: 'Mise à jour impossible pour le moment.' }); // Stripe réessaiera
  }
});
