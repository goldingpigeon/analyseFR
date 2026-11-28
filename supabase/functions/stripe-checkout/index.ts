// Démarre un paiement Stripe (abonnement Pro ou Max) et renvoie l'adresse de la page de paiement.
import { admin, CORS, getUser, json, safeReturnUrl } from '../_shared/common.ts';
import { priceFor, stripe } from '../_shared/stripe.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  try {
    const user = await getUser(req);
    if (!user) return json(401, { error: 'Connectez-vous pour vous abonner.' });
    const body = await req.json().catch(() => ({}));
    const plan = body?.plan === 'max' ? 'max' : body?.plan === 'pro' ? 'pro' : null;
    if (!plan) return json(400, { error: 'Formule inconnue.' });

    const s = stripe();
    const price = priceFor(plan);
    if (!s || !price) return json(503, { code: 'not_configured', error: 'Les paiements ne sont pas encore disponibles.' });

    const returnUrl = safeReturnUrl(body?.returnUrl);
    const db = admin();
    const { data: existing } = db
      ? await db.from('subscriptions').select('stripe_customer_id, status').eq('user_id', user.id).maybeSingle()
      : { data: null };

    // Déjà abonné : on envoie vers l'espace client Stripe pour changer de formule.
    if (existing?.stripe_customer_id && ['active', 'trialing', 'past_due'].includes(existing.status)) {
      const portal = await s.billingPortal.sessions.create({ customer: existing.stripe_customer_id, return_url: returnUrl });
      return json(200, { url: portal.url });
    }

    const session = await s.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      ...(existing?.stripe_customer_id ? { customer: existing.stripe_customer_id } : { customer_email: user.email || undefined }),
      client_reference_id: user.id,
      metadata: { user_id: user.id, plan },
      subscription_data: { metadata: { user_id: user.id, plan } },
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
