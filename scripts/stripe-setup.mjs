// Prépare Stripe pour le site : produits, prix, notifications (webhook) et espace client.
// Lancé par le workflow « Configurer Stripe ». Peut être relancé sans créer de doublons.
//
//   node scripts/stripe-setup.mjs preparer <fichier>   crée tout et écrit les secrets pour Supabase
//   node scripts/stripe-setup.mjs nettoyer <fichier>   supprime les anciennes notifications, une fois les secrets enregistrés
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const [action, file] = process.argv.slice(2);
const key = (process.env.STRIPE_SECRET_KEY ?? '').trim();
const ref = (process.env.PROJECT_REF ?? '').trim();
const api = process.env.STRIPE_API ?? 'https://api.stripe.com'; // remplacé seulement par les tests
const site = process.env.SITE_URL || 'https://goldingpigeon.github.io/analyseFR/';

const stop = (message) => {
  console.log(`::error::${message}`);
  process.exit(1);
};
if (!['preparer', 'nettoyer'].includes(action) || !file) stop('Usage : stripe-setup.mjs preparer|nettoyer <fichier>');
if (!key) stop('Ajoutez le secret STRIPE_SECRET_KEY (Settings → Secrets and variables → Actions → onglet Secrets).');
if (!/^sk_(test|live)_/.test(key)) stop('STRIPE_SECRET_KEY doit être la clé secrète : elle commence par sk_test_ ou sk_live_.');
if (!/^[a-z0-9]+$/.test(ref)) stop('Référence du projet Supabase invalide.');

/** { a: { b: [1] } } → a[b][0]=1, le format attendu par Stripe. */
function form(value, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(value)) {
    const name = prefix ? `${prefix}[${k}]` : k;
    if (v !== null && typeof v === 'object') form(v, name, out);
    else if (v !== undefined) out.append(name, String(v));
  }
  return out;
}

async function stripe(method, path, params = {}) {
  const body = form(params);
  const query = method === 'GET' && body.size ? `?${body}` : '';
  const r = await fetch(`${api}/v1${path}${query}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(method === 'POST' && { 'Content-Type': 'application/x-www-form-urlencoded' }) },
    body: method === 'POST' ? body : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const e = new Error(j.error?.message ?? `erreur ${r.status}`);
  e.code = j.error?.code;
  throw e;
}

const HOOK_URL = `https://${ref}.supabase.co/functions/v1/stripe-webhook`;
const hooks = async () => (await stripe('GET', '/webhook_endpoints', { limit: 100 })).data.filter((w) => w.url === HOOK_URL);

/* Mêmes montants que ceux affichés sur le site (src/lib/plan.tsx). */
const PLANS = [
  { id: 'analysefr_pro', name: 'Pro', cents: 500 },
  { id: 'analysefr_max', name: 'Max', cents: 1500 },
];

async function product({ id, name }) {
  try {
    const p = await stripe('GET', `/products/${id}`);
    if (!p.active) await stripe('POST', `/products/${id}`, { active: true });
  } catch (e) {
    if (e.code !== 'resource_missing') throw e;
    await stripe('POST', '/products', { id, name });
  }
}

async function price({ id, cents }) {
  const { data } = await stripe('GET', '/prices', { product: id, active: true, limit: 100 });
  const same = data.find((p) => p.unit_amount === cents && p.currency === 'eur' && p.recurring?.interval === 'month' && p.recurring.interval_count === 1);
  if (same) return same.id;
  const created = await stripe('POST', '/prices', { product: id, unit_amount: cents, currency: 'eur', recurring: { interval: 'month' }, tax_behavior: 'inclusive' });
  return created.id;
}

async function portal(products) {
  const settings = {
    business_profile: { headline: 'Votre abonnement' },
    default_return_url: site,
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'address', 'name'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      subscription_update: { enabled: true, default_allowed_updates: ['price'], proration_behavior: 'create_prorations', products },
    },
    metadata: { app: 'analysefr' },
  };
  const { data } = await stripe('GET', '/billing_portal/configurations', { active: true, limit: 100 });
  const mine = data.find((c) => c.metadata?.app === 'analysefr');
  return (await stripe('POST', `/billing_portal/configurations${mine ? `/${mine.id}` : ''}`, settings)).id;
}

async function preparer() {
  const prices = [];
  for (const p of PLANS) {
    await product(p);
    prices.push(await price(p));
  }
  const config = await portal(PLANS.map((p, i) => ({ product: p.id, prices: [prices[i]] })));
  // Le code de signature n'est donné qu'à la création : on crée une nouvelle notification à chaque fois,
  // et l'étape « nettoyer » retire l'ancienne quand le nouveau code est bien enregistré.
  const hook = await stripe('POST', '/webhook_endpoints', {
    url: HOOK_URL,
    description: 'analyseFR',
    enabled_events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'],
  });
  console.log(`::add-mask::${hook.secret}`);
  const secrets = {
    STRIPE_SECRET_KEY: key,
    STRIPE_WEBHOOK_SECRET: hook.secret,
    STRIPE_PRICE_PRO: prices[0],
    STRIPE_PRICE_MAX: prices[1],
    STRIPE_PORTAL_CONFIG: config,
  };
  writeFileSync(file, Object.entries(secrets).map(([k, v]) => `${k}=${v}\n`).join(''), { mode: 0o600 });
  console.log(`Stripe est prêt (mode ${key.startsWith('sk_live_') ? 'RÉEL' : 'test'}).`);
}

async function nettoyer() {
  const secret = readFileSync(file, 'utf8');
  if (!secret.includes('STRIPE_WEBHOOK_SECRET=')) stop('Secrets introuvables.');
  const all = (await hooks()).sort((a, b) => b.created - a.created);
  for (const old of all.slice(1)) await stripe('DELETE', `/webhook_endpoints/${old.id}`);
  const live = key.startsWith('sk_live_');
  const text = live
    ? '## Paiements actifs en mode réel\n\nLes cartes seront vraiment débitées.\n'
    : '## Paiements actifs en mode test\n\nEssayez sur le site avec la carte `4242 4242 4242 4242`, une date future et n’importe quel code. Aucun argent n’est prélevé.\n\nPour passer en réel : remplacez le secret `STRIPE_SECRET_KEY` par la clé `sk_live_…`, puis relancez ce workflow.\n';
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  console.log('Terminé.');
}

try {
  await (action === 'preparer' ? preparer() : nettoyer());
} catch (e) {
  stop(`Stripe a refusé la demande : ${e.message}`);
}
