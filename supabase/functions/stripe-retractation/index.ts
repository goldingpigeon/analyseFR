// Droit de rétractation (14 jours) : { action: 'etat' } dit s'il est ouvert, { action: 'confirmer' } l'exerce.
// La confirmation rembourse intégralement les paiements de l'abonnement puis l'arrête aussitôt.
import { admin, CORS, getUser, json } from '../_shared/common.ts';
import { planForPrice, type Stripe, stripe } from '../_shared/stripe.ts';
import { OPEN, pickSubscription, syncCustomer } from '../_shared/subscription.ts';

const DAY = 86_400;
/** Délai annoncé, puis marge : le délai légal est prolongé quand il finit un week-end ou un jour férié. */
const DAYS = 14;
const MARGIN = 3;

async function refundAll(s: Stripe, subscription: string): Promise<number> {
  let cents = 0;
  for await (const invoice of s.invoices.list({ subscription, status: 'paid', limit: 100 })) {
    for await (const p of s.invoicePayments.list({ invoice: invoice.id!, status: 'paid', limit: 100 })) {
      const pi = p.payment?.payment_intent;
      const id = typeof pi === 'string' ? pi : pi?.id;
      if (!id || !p.amount_paid) continue;
      try {
        await s.refunds.create({ payment_intent: id, metadata: { motif: 'retractation' } }, { idempotencyKey: `retractation-${id}` });
      } catch (e) {
        if ((e as { code?: string }).code !== 'charge_already_refunded') throw e; // nouvel essai après une coupure
      }
      cents += p.amount_paid;
    }
  }
  return cents;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  try {
    const user = await getUser(req);
    if (!user) return json(401, { error: 'Connectez-vous.' });
    const body = await req.json().catch(() => ({}));
    const s = stripe();
    const db = admin();
    if (!s || !db) return json(503, { code: 'not_configured', error: 'Les paiements ne sont pas encore disponibles.' });

    const { data, error } = await db.from('subscriptions').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
    if (error) throw new Error(error.message);
    const customer = data?.stripe_customer_id;
    const sub = customer ? pickSubscription((await s.subscriptions.list({ customer, status: 'all', limit: 100 })).data) : null;
    const now = Math.floor(Date.now() / 1000);
    const open = !!sub && OPEN.includes(sub.status) && now < sub.created + (DAYS + MARGIN) * DAY;
    if (!open) return body?.action === 'confirmer' ? json(409, { error: 'Le délai de rétractation est passé, ou aucun abonnement n’est en cours.' }) : json(200, { open: false });

    const contract = {
      plan: planForPrice(sub.items.data[0]?.price.id) ?? (sub.metadata?.plan === 'max' ? 'max' : 'pro'),
      reference: sub.id,
      since: new Date(sub.created * 1000).toISOString(),
      until: new Date((sub.created + DAYS * DAY) * 1000).toISOString(),
    };
    if (body?.action !== 'confirmer') return json(200, { open: true, email: user.email, ...contract });

    const at = new Date().toISOString();
    const refunded = await refundAll(s, sub.id); // d'abord rembourser : en cas d'échec, on peut recommencer
    await s.subscriptions.update(sub.id, { metadata: { retractation: at } });
    await s.subscriptions.cancel(sub.id, { prorate: false, invoice_now: false });
    await syncCustomer(s, db, customer, user.id);
    return json(200, { done: true, at, refunded, email: user.email, ...contract });
  } catch (e) {
    console.error(e);
    return json(500, { error: `La rétractation n'a pas pu être enregistrée (${(e as Error).message ?? e}). Réessayez ou écrivez-nous.` });
  }
});
