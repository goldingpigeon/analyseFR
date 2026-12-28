// Ouvre l'espace client Stripe (factures, changement de formule, résiliation).
import { admin, CORS, getUser, json, safeReturnUrl } from '../_shared/common.ts';
import { portalConfig, stripe } from '../_shared/stripe.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  try {
    const user = await getUser(req);
    if (!user) return json(401, { error: 'Connectez-vous.' });
    const s = stripe();
    const db = admin();
    if (!s || !db) return json(503, { code: 'not_configured', error: 'Les paiements ne sont pas encore disponibles.' });
    const { data, error } = await db.from('subscriptions').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data?.stripe_customer_id) return json(404, { error: "Aucun abonnement payant n'est associé à ce compte." });
    const body = await req.json().catch(() => ({}));
    const portal = await s.billingPortal.sessions.create({ customer: data.stripe_customer_id, locale: 'fr', ...portalConfig(), return_url: safeReturnUrl(body?.returnUrl) });
    return json(200, { url: portal.url });
  } catch (e) {
    console.error(e);
    return json(500, { error: `L'espace client n'a pas pu s'ouvrir (${(e as Error).message ?? e}).` });
  }
});
