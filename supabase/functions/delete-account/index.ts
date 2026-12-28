// Supprime définitivement le compte de l'utilisateur connecté (et, en cascade, ses conversations et compteurs).
// Refuse tant qu'un abonnement payant est actif : il faut d'abord le résilier (sinon Stripe continuerait de facturer).
import { admin, CORS, getUser, json } from '../_shared/common.ts';
import { stripe } from '../_shared/stripe.ts';
import { OPEN, syncCustomer, willCancel } from '../_shared/subscription.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  try {
    const user = await getUser(req);
    if (!user) return json(401, { error: 'Connectez-vous.' });
    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== 'SUPPRIMER') return json(400, { error: 'Confirmation manquante.' });
    const db = admin();
    if (!db) return json(503, { error: 'Suppression indisponible pour le moment.' });

    // État réel chez Stripe si possible, sinon le dernier état connu.
    const { data: row, error: readError } = await db.from('subscriptions').select('status, stripe_customer_id').eq('user_id', user.id).maybeSingle();
    if (readError && !['42P01', 'PGRST205'].includes(readError.code)) throw new Error(readError.message);
    const s = stripe();
    const sub = s && row?.stripe_customer_id ? await syncCustomer(s, db, row.stripe_customer_id, user.id) : null;
    const status = s ? sub?.status : row?.status;
    // Résiliation déjà programmée et rien d'impayé : Stripe ne facturera plus, on peut supprimer.
    const ending = !!sub && willCancel(sub) && ['active', 'trialing'].includes(sub.status);
    if (status && OPEN.includes(status) && !ending) {
      return json(409, { error: 'Résiliez d’abord votre abonnement (Paramètres → Abonnement → Résilier votre contrat), puis supprimez le compte.' });
    }
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw new Error(error.message);
    return json(200, { deleted: true });
  } catch (e) {
    console.error(e);
    return json(500, { error: `Le compte n'a pas pu être supprimé (${(e as Error).message ?? e}).` });
  }
});
