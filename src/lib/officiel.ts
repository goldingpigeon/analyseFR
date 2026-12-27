/**
 * Récupération directe des permis depuis l'API officielle du ministère (DiDo, données Sitadel).
 * Le filtrage par commune / département / date est fait par le serveur : seuls les permis
 * demandés sont téléchargés (quelques Ko à quelques Mo au lieu de plusieurs centaines de Mo).
 * L'API autorise les appels depuis le navigateur (CORS).
 */
const BASE = 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles';

export const OFFICIAL_TYPES = [
  { id: 'locaux', label: 'Locaux non résidentiels', rid: 'f8f0700f-806c-40a7-83b1-f21cf507e7c4' },
  { id: 'logements', label: 'Logements', rid: '8b35affb-55fc-4c1f-915b-7750f974446a' },
  { id: 'amenager', label: "Permis d'aménager", rid: '96883f50-538b-41f9-a059-c6eb97e6a23a' },
  { id: 'demolir', label: 'Permis de démolir', rid: '1a9a2f0c-56fe-4e69-84a7-fbbda2121f02' },
] as const;
export type OfficialTypeId = (typeof OFFICIAL_TYPES)[number]['id'];

export interface OfficialQuery {
  communes: string[]; // codes INSEE
  deps: string[]; // codes département
  from?: string; // AAAA-MM-JJ (inclus)
  types: OfficialTypeId[];
}

/** Au-delà, on demande d'affiner (le navigateur peut traiter plus, mais le téléchargement devient long). */
const MAX_ROWS = 150_000;

function filters(q: OfficialQuery): string {
  const p = new URLSearchParams();
  const list = (v: string[]) => (v.length === 1 ? `eq:${v[0]}` : `in:${v.join(',')}`);
  if (q.communes.length) p.set('COMM', list(q.communes));
  if (q.deps.length) p.set('DEP_CODE', list(q.deps));
  if (q.from) p.set('DATE_REELLE_AUTORISATION', `gte:${q.from}`);
  return p.toString();
}

/** « 2026-01 » → « 2025-12 ». */
function previousMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
}

/**
 * Compte les permis dans la dernière édition publiée.
 * Quelques jours par mois, le ministère annonce la prochaine édition (« millésime ») avant de l'ouvrir :
 * l'API refuse alors toute demande sans millésime. On utilise dans ce cas l'édition précédente.
 */
async function countRows(rid: string, f: string, signal?: AbortSignal): Promise<{ total: number; millesime?: string }> {
  const ask = (m?: string) => fetch(`${BASE}/${rid}/count?${m ? `millesime=${m}&` : ''}${f}`, { signal });
  const first = await ask();
  if (first.ok) return { total: (await first.json()).total ?? 0 };
  const message = String((await first.json().catch(() => ({}))).message ?? '');
  if (first.status === 400 && /mill[ée]sime/i.test(message)) {
    const meta = await fetch(`${BASE}/${rid}`, { signal });
    let m = meta.ok ? String((await meta.json()).millesime ?? '') : '';
    for (let i = 0; i < 2 && /^\d{4}-\d{2}$/.test(m); i++) {
      m = previousMonth(m);
      const r = await ask(m);
      if (r.ok) return { total: (await r.json()).total ?? 0, millesime: m };
    }
  }
  throw new Error(message || `erreur ${first.status}`);
}

export function zoneLabel(q: OfficialQuery): string {
  const parts: string[] = [];
  if (q.communes.length) parts.push(q.communes.length > 3 ? `${q.communes.length} communes` : q.communes.join(', '));
  if (q.deps.length) parts.push(`dép. ${q.deps.join(', ')}`);
  return parts.join(' · ') || 'France entière';
}

export interface OfficialFile {
  type: (typeof OFFICIAL_TYPES)[number];
  file: File;
  rows: number;
}

/** Télécharge les permis demandés, un fichier CSV par type. */
export async function fetchOfficial(
  q: OfficialQuery,
  onStep: (msg: string) => void,
  signal?: AbortSignal,
): Promise<OfficialFile[]> {
  if (!q.communes.length && !q.deps.length) {
    throw new Error('Indiquez au moins une commune (code INSEE) ou un département.');
  }
  const out: OfficialFile[] = [];
  const f = filters(q);
  for (const id of q.types) {
    const type = OFFICIAL_TYPES.find((t) => t.id === id);
    if (!type) continue;
    onStep(`${type.label} : interrogation de la base officielle…`);
    let total: number;
    let millesime: string | undefined;
    try {
      ({ total, millesime } = await countRows(type.rid, f, signal));
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      throw new Error(`La base officielle du ministère n’a pas pu répondre (${(e as Error).message.replace(/\.$/, '')}). Réessayez plus tard.`);
    }
    if (total > MAX_ROWS) {
      throw new Error(`${type.label} : ${total.toLocaleString('fr-FR')} permis correspondent. Ajoutez un filtre (commune, date de début) pour réduire.`);
    }
    if (!total) {
      onStep(`${type.label} : aucun permis.`);
      continue;
    }
    onStep(`${type.label} : téléchargement de ${total.toLocaleString('fr-FR')} permis…`);
    let r: Response;
    try {
      r = await fetch(`${BASE}/${type.rid}/csv?${millesime ? `millesime=${millesime}&` : ''}withColumnName=true&withColumnDescription=false&withColumnUnit=false&${f}`, { signal });
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      throw new Error(`${type.label} : le téléchargement a été interrompu. Vérifiez votre connexion et réessayez.`);
    }
    if (!r.ok) throw new Error(`${type.label} : la base officielle a répondu avec une erreur (${r.status}).`);
    const blob = await r.blob();
    // nom simple (lettres, chiffres, tirets) : certains navigateurs refusent les caractères spéciaux
    const zone = [...q.communes, ...q.deps.map((d) => `dep${d}`)].join('-').slice(0, 60);
    const name = `permis_${type.id}_${zone}${q.from ? `_depuis_${q.from}` : ''}.csv`;
    out.push({ type, file: new File([blob], name, { type: 'text/csv' }), rows: total });
  }
  return out;
}

/** Lit l'action « [[PERMIS …]] » que l'assistant écrit pour lancer une récupération. */
export function parseAction(text: string): { query: OfficialQuery; raw: string } | null {
  const m = text.match(/\[\[PERMIS([^\]]*)\]\]/);
  if (!m) return null;
  const args = new Map<string, string>();
  for (const part of m[1].trim().split(/\s+/)) {
    const [k, v] = part.split('=');
    if (k && v) args.set(k.toLowerCase(), v);
  }
  const codes = (v?: string) => (v ? v.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean) : []);
  const communes = codes(args.get('commune') ?? args.get('communes')).filter((c) => /^(\d{5}|2[AB]\d{3})$/.test(c));
  const deps = codes(args.get('dep') ?? args.get('departement')).map((d) => (/^\d$/.test(d) ? `0${d}` : d)).filter((d) => /^(\d{2,3}|2[AB])$/.test(d));
  const valid = new Set(OFFICIAL_TYPES.map((t) => t.id as string));
  let types = codes(args.get('types')).map((t) => t.toLowerCase()).filter((t) => valid.has(t)) as OfficialTypeId[];
  if (!types.length) types = ['locaux', 'logements'];
  const from = args.get('depuis') ?? args.get('from');
  return {
    raw: m[0],
    query: { communes, deps, types, from: from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : undefined },
  };
}

/** Texte de réponse sans l'action (qui ne doit pas s'afficher). */
export const stripAction = (text: string) => text.replace(/\n?\[\[PERMIS[^\]]*\]\]\n?/g, '\n').replace(/\[(\[([A-Z]*|PERMIS[^\]]*\]?))?$/, '');
