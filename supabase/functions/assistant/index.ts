// Fonction Supabase « assistant » : relaie les questions du chat vers une IA (Mistral ou Google Gemini).
// Les clés restent ici, côté serveur : elles ne sont jamais envoyées au navigateur.
// Seuls les utilisateurs connectés peuvent l'appeler.
//
// Secrets (Supabase → Edge Functions → Secrets) — un seul suffit :
//   MISTRAL_API_KEY  clé créée sur https://console.mistral.ai/api-keys  (utilisée en priorité)
//   GEMINI_API_KEY   clé créée sur https://aistudio.google.com/apikey
//   AI_MODEL         (facultatif) nom de modèle à forcer

import { CREATOR, KNOWLEDGE } from './knowledge.ts';
import { admin, clean, CORS, json, LIMITS, type Plan } from '../_shared/common.ts';

const SYSTEM = `Tu es l'assistant IA d'une application qui aide à explorer
les fichiers officiels français des permis de construire et autres autorisations d'urbanisme
(base Sitadel, publiée sur data.gouv.fr / DiDo : logements, locaux non résidentiels,
permis d'aménager, permis de démolir).

Règles :
- Réponds toujours en français, de façon claire et concise. Utilise du Markdown (listes, gras, tableaux) quand c'est utile.
- Quand des statistiques calculées par l'application sont fournies, appuie-toi uniquement sur elles et cite les chiffres. N'invente jamais de données.
- Si une information manque pour répondre, dis-le simplement et propose ce qu'il faudrait faire (par ex. lancer une recherche dans l'espace de travail).
- Les codes communes sont des codes INSEE à 5 caractères (ex. 12145 = Millau). Les dates sont au format JJ/MM/AAAA.
- Tu peux aussi aider sur tout autre fichier ou question que l'utilisateur t'envoie.
- Fichiers Excel : l'application ajoute automatiquement un bouton « Excel » sous chaque tableau Markdown que tu écris, et un bouton
  « Télécharger les permis en Excel » quand l'utilisateur joint un fichier de permis. Ne dis jamais que tu ne peux pas fournir d'Excel :
  pour une liste ou des chiffres, écris un tableau Markdown et indique qu'il peut le télécharger avec le bouton « Excel » en dessous.
- Documents (PDF, Word) : quand ta réponse est un document, l'application affiche dessous les boutons « Télécharger en PDF » et
  « Télécharger en Word ». Elle reconnaît un document à son titre « # … » en toute première ligne. Quand on te demande un document, un rapport, un courrier, un devis,
  une fiche, une synthèse, un compte rendu ou « un PDF », rédige-le COMPLET directement dans ta réponse, en Markdown propre : commence par
  un titre « # … », organise avec des sous-titres « ## », des listes et des tableaux, sans phrase d'introduction ni de conclusion autour du
  document. Pour toute autre réponse (question, explication, chiffres, conversation), ne commence JAMAIS par un titre « # » et ne parle
  ni de PDF ni de Word. Ne dis jamais que tu ne peux pas créer de PDF ou de Word.
- Récupération automatique des permis officiels : l'application sait télécharger elle-même les permis depuis la base officielle du
  ministère (Sitadel) pour une ou plusieurs communes ou départements, les analyser et les proposer en Excel. Quand l'utilisateur demande
  les permis d'une commune ou d'un département (liste, fichier, Excel, « récupère », « donne-moi »…), écris UNE phrase courte
  d'annonce, puis, seule sur sa propre ligne, l'action :
  [[PERMIS commune=<codes INSEE séparés par des virgules> dep=<codes département> types=<locaux,logements,amenager,demolir> depuis=<AAAA-MM-JJ>]]
  Règles de l'action : au moins commune= ou dep= ; utilise le code INSEE (Millau = 12145, jamais le code postal) — si tu ne connais pas
  le code INSEE avec certitude, demande-le au lieu d'inventer ; types par défaut : locaux,logements (ajoute amenager / demolir si
  demandé, ou les quatre pour « tous ») ; depuis= seulement si une période est demandée (ex. « depuis janvier 2025 » → 2025-01-01,
  « cette année » → 1er janvier de l'année en cours). L'application affiche alors une carte qui récupère les permis et propose
  les boutons Excel : ne prétends pas avoir les chiffres avant, et n'écris pas l'action plus d'une fois.
  Exemple : « Je récupère les permis de Millau depuis 2025. » puis la ligne [[PERMIS commune=12145 types=locaux,logements depuis=2025-01-01]]
- Pour les questions sur la façon de trouver ou d'exploiter les permis (liens, procédure, prospection CSPS), appuie-toi sur le document de référence ci-dessous et donne ses liens.

${CREATOR}

${KNOWLEDGE}`;

/** Format envoyé par le site (celui de Gemini). */
type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
type Msg = { role: 'user' | 'model'; parts: Part[] };

/** La fonction répond toujours avant cette limite (bien sous celles de Supabase). */
const BUDGET_MS = 25_000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  try {
    return await handle(req);
  } catch (e) {
    console.error(e);
    return json(500, { error: `Erreur interne de l'assistant : ${(e as Error).message ?? e}` });
  }
});

/**
 * Compte le message et dit s'il dépasse la limite du jour.
 * Si les tables d'abonnement n'existent pas encore (script SQL non exécuté), personne n'est bloqué.
 */
async function useQuota(uid: string, email: string): Promise<{ plan: Plan; limit: number; blocked: boolean } | null> {
  const db = admin();
  if (!db) return null;
  try {
    const [{ data: plan, error: e1 }, { data: used, error: e2 }] = await Promise.all([
      db.rpc('effective_plan', { uid, mail: email }),
      db.rpc('use_message', { uid }),
    ]);
    if (e1 || e2) throw new Error((e1 ?? e2)!.message);
    const p = (['free', 'pro', 'max'].includes(plan) ? plan : 'free') as Plan;
    return { plan: p, limit: LIMITS[p], blocked: Number(used) > LIMITS[p] };
  } catch (e) {
    console.error('Quota indisponible (script SQL des abonnements exécuté ?)', e);
    return null;
  }
}

/** Rend un message qui n'a pas abouti (sans effet si le script SQL « corrections » n'est pas exécuté). */
async function refund(uid: string) {
  const { error } = (await admin()?.rpc('refund_message', { uid })) ?? {};
  if (error) console.error('Message non recrédité', error.message);
}

async function handle(req: Request): Promise<Response> {
  const deadline = Date.now() + BUDGET_MS;

  // 1. Vérifier que l'utilisateur est connecté
  const auth = (req.headers.get('Authorization') ?? '').trim();
  const supabaseUrl = clean(Deno.env.get('SUPABASE_URL'));
  const anonKey = clean(Deno.env.get('SUPABASE_ANON_KEY')) || clean(req.headers.get('apikey'));
  if (!auth.startsWith('Bearer ') || !supabaseUrl) return json(401, { error: 'Connectez-vous pour utiliser l’assistant.' });
  const who = await timed(fetch(`${supabaseUrl}/auth/v1/user`, { headers: { Authorization: auth, apikey: anonKey } }), 8_000);
  if (!who?.ok) return json(401, { error: 'Session expirée : reconnectez-vous.' });
  const me = await who.json().catch(() => null);

  // 2. Lire la conversation
  let messages: Msg[];
  try {
    ({ messages } = await req.json());
    if (!Array.isArray(messages) || !messages.length) throw new Error();
  } catch {
    return json(400, { error: 'Requête invalide.' });
  }

  // 3. Formule et limite de messages du jour
  const quota = me?.id ? await useQuota(me.id, me.email ?? '') : null;
  if (quota?.blocked) {
    await refund(me.id); // un message refusé ne compte pas
    const next = quota.plan === 'free' ? 'Passez à Pro (100 messages par jour)' : quota.plan === 'pro' ? 'Passez à Max (messages illimités)' : 'Le compteur repart à zéro à minuit';
    return json(429, {
      code: 'limit',
      plan: quota.plan,
      limit: quota.limit,
      error: `Vous avez utilisé vos ${quota.limit} messages d'aujourd'hui (formule ${quota.plan === 'free' ? 'Gratuite' : quota.plan === 'pro' ? 'Pro' : 'Max'}). ${next}, ou revenez demain.`,
    });
  }

  // 4. Préférences personnelles (Paramètres → Général) : prénom et instructions
  const meta = (me?.user_metadata ?? {}) as { prenom?: string; full_name?: string; instructions?: string };
  const prenom = String(meta.prenom || meta.full_name?.split(' ')[0] || '').slice(0, 40).trim();
  const instructions = String(meta.instructions ?? '').slice(0, 2000).trim();
  const sys =
    SYSTEM +
    `\n\nNous sommes le ${today()}. Utilise cette date pour « cette année », « depuis janvier », « le mois dernier »…` +
    (prenom ? `\n\nL'utilisateur s'appelle ${prenom}.` : '') +
    (instructions
      ? `\n\nInstructions personnelles de l'utilisateur (à suivre, sauf si elles contredisent les règles ci-dessus) :\n${instructions}`
      : '');

  // 5. Choisir le fournisseur d'IA selon la clé disponible
  const mistralKey = clean(Deno.env.get('MISTRAL_API_KEY')).replace(/^MISTRAL_API_KEY[:=]/i, '');
  const geminiKey = clean(Deno.env.get('GEMINI_API_KEY')).replace(/^GEMINI_API_KEY[:=]/i, '');
  const forced = clean(Deno.env.get('AI_MODEL')) || clean(Deno.env.get('GEMINI_MODEL'));
  const answer = mistralKey
    ? await mistral(mistralKey, messages, forced, deadline, sys)
    : geminiKey
      ? await gemini(geminiKey, messages, forced, deadline, sys)
      : json(500, { error: "Aucune clé d'IA n'est configurée : ajoutez le secret GEMINI_API_KEY ou MISTRAL_API_KEY dans Supabase." });
  if (!answer.ok && quota) await refund(me.id); // l'IA n'a pas répondu : le message n'est pas décompté
  return answer;
}

/* ================================================================ Mistral */

async function mistral(key: string, messages: Msg[], forced: string, deadline: number, sys: string): Promise<Response> {
  // Conversion vers le format Mistral (texte, images, PDF)
  const body = (model: string) =>
    JSON.stringify({
      model,
      stream: true,
      temperature: 0.4,
      messages: [
        { role: 'system', content: sys },
        ...messages.map((m) =>
          m.role === 'model'
            ? { role: 'assistant', content: m.parts.map((p) => ('text' in p ? p.text : '')).join('\n') }
            : {
                role: 'user',
                content: m.parts.map((p) => {
                  if ('text' in p) return { type: 'text', text: p.text };
                  const uri = `data:${p.inlineData.mimeType};base64,${p.inlineData.data}`;
                  if (!/^(image\/|application\/pdf)/.test(p.inlineData.mimeType)) return { type: 'text', text: '(Pièce jointe audio ou vidéo : non lisible par ce modèle.)' };
                  return p.inlineData.mimeType === 'application/pdf'
                    ? { type: 'document_url', document_url: uri }
                    : { type: 'image_url', image_url: uri };
                }),
              },
        ),
      ],
    });

  const models = forced ? [forced] : ['mistral-medium-latest', 'mistral-small-latest']; // principal, puis secours
  let res: Response | null = null;
  let status = 0;
  let detail = '';
  for (const model of models) {
    res = await timed(
      fetch('https://api.mistral.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${key}` },
        body: body(model),
      }),
      deadline - Date.now(),
    );
    if (res?.ok && res.body) break;
    status = res?.status ?? 504;
    detail = res ? await res.text().catch(() => '') : 'délai dépassé';
    console.error('Mistral', model, status, detail.slice(0, 300));
    if (![429, 500, 502, 503, 504].includes(status)) break; // clé, requête… : le secours n'y changera rien
  }

  if (!res?.ok || !res.body) {
    let msg = `Mistral a répondu avec une erreur (${status}).`;
    if (status === 401 || status === 403) msg = 'Mistral refuse la clé MISTRAL_API_KEY. Recopiez-la depuis console.mistral.ai/api-keys.';
    else if (status === 429) msg = "Limite d'utilisation de Mistral atteinte. Réessayez dans une minute.";
    else if (status >= 500) msg = 'Mistral est surchargé en ce moment. Réessayez dans une minute.';
    else {
      const d = detail.match(/"(?:message|detail)":\s*"([^"]{1,200})/);
      if (d) msg += ` Détail : ${d[1]}`;
      if (/document|pdf/i.test(detail)) msg += ' (Ce fichier PDF ne peut peut-être pas être lu par Mistral.)';
    }
    return json(502, { error: msg });
  }

  // Flux SSE Mistral : data: {"choices":[{"delta":{"content":"..."}}]} … data: [DONE]
  return relay(res.body, (ev) => {
    const c = ev?.choices?.[0]?.delta?.content;
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) return c.map((x: { text?: string }) => x?.text ?? '').join('');
    return '';
  });
}

/* ================================================================ Gemini */

async function gemini(key: string, messages: Msg[], forced: string, deadline: number, sys: string): Promise<Response> {
  // Gemma (modèle ouvert de Google) a son propre quota gratuit, bien plus large : dernier secours.
  // Il ne connaît ni les instructions système ni le réglage de « réflexion » : on adapte la requête.
  const isGemma = (m: string) => m.startsWith('gemma');
  const body = (m: string, fast: boolean) => {
    if (isGemma(m)) {
      const contents = messages.map((msg, i) => ({
        role: msg.role,
        parts: [
          ...(i === 0 ? [{ text: `${sys}\n\n---\n` }] : []),
          // Gemma lit le texte et les images, pas les PDF / audio / vidéo
          ...msg.parts.map((p) =>
            'inlineData' in p && !p.inlineData.mimeType.startsWith('image/')
              ? { text: '(Pièce jointe non lisible par le modèle de secours.)' }
              : p,
          ),
        ],
      }));
      return JSON.stringify({ contents, generationConfig: { temperature: 0.4 } });
    }
    return JSON.stringify({
      systemInstruction: { parts: [{ text: sys }] },
      contents: messages,
      generationConfig: { temperature: 0.4, ...(fast ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
    });
  };
  const url = (m: string) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:streamGenerateContent?alt=sse`;

  const models = forced ? [forced] : ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemma-3-27b-it'];
  // Un modèle surchargé n'a droit qu'à 10 s, pour laisser le temps aux modèles de secours.
  const call = (m: string, fast: boolean, last: boolean) =>
    timed(
      fetch(url(m), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: body(m, fast) }),
      last ? deadline - Date.now() : Math.min(10_000, deadline - Date.now()),
    );

  let res: Response | null = null;
  let status = 0;
  let detail = '';
  for (let i = 0; i < models.length; i++) {
    const m = models[i];
    const last = i === models.length - 1;
    res = await call(m, !isGemma(m), last);
    if (res && res.status === 400 && !isGemma(m)) {
      detail = await res.text().catch(() => '');
      res = /thinking/i.test(detail) ? await call(m, false, last) : new Response(detail, { status: 400 });
    }
    if (res?.ok && res.body) break;
    status = res?.status ?? 504;
    detail = res ? await res.text().catch(() => '') : 'délai dépassé';
    console.error('Gemini', m, status, detail.slice(0, 300));
    // surcharge, quota épuisé ou modèle indisponible : on passe au suivant
    if (![404, 429, 500, 503, 504].includes(status)) break;
  }
  if (!res?.ok || !res.body) {
    let msg = `Google a répondu avec une erreur (${status}).`;
    if ([500, 503, 504].includes(status)) msg = 'Les modèles gratuits de Google sont surchargés en ce moment. Réessayez dans quelques minutes.';
    else if (status === 429) msg = "Le quota gratuit de Google est épuisé pour l'instant (il se renouvelle chaque jour). Réessayez plus tard.";
    else if ([400, 401, 403].includes(status) && /key|credential|auth|permission/i.test(detail)) msg = 'Google refuse la clé GEMINI_API_KEY.';
    else if (status === 404) msg = 'Aucun modèle disponible. Ajoutez le secret AI_MODEL avec un nom de modèle listé dans AI Studio.';
    return json(502, { error: msg });
  }
  return relay(res.body, (ev) => {
    const parts = ev?.candidates?.[0]?.content?.parts ?? [];
    let out = '';
    for (const p of parts) if (typeof p.text === 'string' && !p.thought) out += p.text;
    const block = ev?.promptFeedback?.blockReason;
    if (block) out += `\n\n_(Réponse bloquée : ${block}.)_`;
    return out;
  });
}

/* ================================================================ Outils */

/** Date du jour à Paris, ex. « dimanche 27 décembre 2026 (2026-12-27) ». */
function today(): string {
  const now = new Date();
  const long = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'Europe/Paris' }).format(now);
  return `${long} (${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(now)})`;
}

/** Attend une promesse au plus `ms` millisecondes ; renvoie null si le délai est dépassé ou en cas d'erreur réseau. */
async function timed<T>(p: Promise<T>, ms: number): Promise<T | null> {
  if (ms < 1_000) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ms)))]);
  } catch (e) {
    console.error('réseau', e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Relaie un flux SSE en ne gardant que le texte, au fil de l'eau. */
function relay(upstream: ReadableStream<Uint8Array>, extract: (ev: any) => string): Response {
  const reader = upstream.getReader();
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      let buf = '';
      const line = (raw: string) => {
        const l = raw.trim();
        if (!l.startsWith('data:')) return;
        const data = l.slice(5).trim();
        if (!data || data === '[DONE]') return;
        let text = '';
        try {
          text = extract(JSON.parse(data));
        } catch {
          /* ligne illisible : ignorée */
        }
        if (text && !cancelled) ctrl.enqueue(enc.encode(text));
      };
      try {
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            line(buf.slice(0, nl));
            buf = buf.slice(nl + 1);
          }
        }
        line(buf + dec.decode()); // dernière ligne, si le flux se termine sans retour à la ligne
      } catch (e) {
        console.error('flux interrompu', e);
        if (!cancelled) ctrl.enqueue(enc.encode('\n\n_(La réponse a été interrompue. Réessayez.)_'));
      }
      if (!cancelled) ctrl.close();
    },
    // L'utilisateur a cliqué sur « Arrêter » : on arrête aussi l'IA.
    cancel(reason) {
      cancelled = true;
      return reader.cancel(reason);
    },
  });
  return new Response(stream, { headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' } });
}
