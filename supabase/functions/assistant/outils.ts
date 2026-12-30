// Outils de l'assistant : l'IA demande un calcul, le serveur le fait sur de vraies données.
// Chaque outil renvoie un objet JSON court ; une erreur est renvoyée à l'IA, qui peut corriger sa demande.

type Args = Record<string, unknown>;
interface Outil {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (a: Args, signal: AbortSignal) => unknown;
}

/* ------------------------------------------------------------ Lecture des arguments */

const str = (v: unknown) => (v == null ? '' : String(v).trim());
const list = (v: unknown): string[] => (Array.isArray(v) ? v : v == null || v === '' ? [] : String(v).split(',')).map(str).filter(Boolean);
const num = (v: unknown): number | undefined => {
  if (v == null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Nombre illisible : ${v}`);
  return n;
};
const norm = (s: string) =>
  s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\bste\b/g, 'sainte').replace(/\bst\b/g, 'saint').trim();
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/* ------------------------------------------------------------ Communes */

interface Commune {
  code: string;
  nom: string;
  cp: string[];
  dep: string;
  epci: string;
  pop: number;
  ha: number;
  alt: number | null;
  lat: number;
  lon: number;
  cle: string;
}
interface Base {
  annee: string;
  regions: Record<string, string>;
  deps: Record<string, [string, string]>;
  epcis: Record<string, string>;
  communes: Commune[];
  parCode: Map<string, Commune>;
  parNom: Map<string, Commune[]>;
}
let cache: Promise<Base> | null = null;
/** Lue à la première question de géographie seulement, puis gardée en mémoire. */
function base(): Promise<Base> {
  return (cache ??= (async () => {
    const { default: d } = await import('./communes.json', { with: { type: 'json' } });
    const parCode = new Map<string, Commune>();
    const parNom = new Map<string, Commune[]>();
    const communes = d.lignes.split('\n').map((l: string): Commune => {
      const [code, nom, cp, dep, epci, pop, ha, alt, lat, lon] = l.split('|');
      const c = { code, nom, cp: cp.split(' ').filter(Boolean), dep, epci, pop: +pop, ha: +ha, alt: alt === '' ? null : +alt, lat: lat === '' ? NaN : +lat, lon: lon === '' ? NaN : +lon, cle: norm(nom) };
      parCode.set(code, c);
      parNom.set(c.cle, [...(parNom.get(c.cle) ?? []), c]);
      return c;
    });
    return { annee: d.annee, regions: d.regions, deps: d.deps as unknown as Base['deps'], epcis: d.epcis, communes, parCode, parNom };
  })());
}

/** Distance à vol d'oiseau, en km. */
function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Nombre de lettres à changer pour passer d'un nom à l'autre (3 = trop différent). */
function ecart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > 2) return 3;
    prev = row;
  }
  return prev[b.length];
}

interface Lieu {
  nom: string;
  lat: number;
  lon: number;
  commune?: Commune;
  note?: string;
}
/** « Montpellier », « Saint-Denis (974) », « 34172 » ou « 43.6, 3.9 ». */
function lieu(b: Base, q: string): Lieu {
  const gps = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (gps) {
    const [lat, lon] = [+gps[1], +gps[2]];
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error(`Coordonnées impossibles : ${q}`);
    return { nom: `${lat}, ${lon}`, lat, lon };
  }
  const dep = q.match(/\((\d[\dAB]\d?)\)\s*$/i)?.[1].toUpperCase();
  const name = q.replace(/\([^)]*\)\s*$/, '').replace(/\s+\d{1,2}(er|e|ème|eme)?(\s+arr.*)?$/i, '');
  let found = b.parCode.has(q.toUpperCase()) ? [b.parCode.get(q.toUpperCase())!] : (b.parNom.get(norm(name)) ?? []);
  if (dep) found = found.filter((c) => c.dep === dep);
  if (!found.length) {
    const k = norm(name);
    const near =
      k.length > 2
        ? b.communes
            .filter((c) => !dep || c.dep === dep)
            .map((c) => ({ c, d: c.cle.includes(k) ? 1 : ecart(k, c.cle) }))
            .filter((x) => x.d <= 2)
            .sort((x, y) => x.d - y.d || y.c.pop - x.c.pop)
            .slice(0, 6)
            .map((x) => x.c)
        : [];
    throw new Error(`Commune introuvable : ${q}.${near.length ? ` Noms proches : ${near.map((c) => `${c.nom} (${c.dep})`).join(', ')}.` : ' Donnez une commune française ou des coordonnées « latitude, longitude ».'}`);
  }
  const [c, ...others] = [...found].sort((x, y) => y.pop - x.pop);
  if (Number.isNaN(c.lat)) throw new Error(`Position inconnue pour ${c.nom}.`);
  const note = others.length ? `Plusieurs communes s'appellent ${c.nom} : la plus peuplée (${c.dep}) est utilisée. Autres : ${others.slice(0, 5).map((o) => `${o.nom} (${o.dep})`).join(', ')}.` : undefined;
  return { nom: `${c.nom} (${c.dep})`, lat: c.lat, lon: c.lon, commune: c, note };
}

function depCode(b: Base, q: string): string {
  const up = q.toUpperCase().replace(/^(\d)$/, '0$1');
  if (b.deps[up]) return up;
  const hit = Object.entries(b.deps).find(([, [nom]]) => norm(nom) === norm(q));
  if (!hit) throw new Error(`Département inconnu : ${q}`);
  return hit[0];
}
function regionCode(b: Base, q: string): string {
  if (b.regions[q]) return q;
  const hit = Object.entries(b.regions).find(([, nom]) => norm(nom) === norm(q));
  if (!hit) throw new Error(`Région inconnue : ${q}. Régions : ${Object.values(b.regions).join(', ')}`);
  return hit[0];
}

type Trouvee = Commune & { km?: number };
/** Communes d'une zone : rayon, départements, régions, intercommunalité ou liste. Partagé par deux outils. */
function zone(b: Base, a: Args): { communes: Trouvee[]; centre?: Lieu; notes: string[] } {
  const notes: string[] = [];
  let out: Trouvee[] = b.communes;
  let centre: Lieu | undefined;
  const noms = list(a.communes);
  if (noms.length) {
    out = noms.map((n) => {
      const l = lieu(b, n);
      if (l.note) notes.push(l.note);
      if (!l.commune) throw new Error('« communes » attend des noms ou des codes INSEE.');
      return l.commune;
    });
  }
  const deps = list(a.departements).map((d) => depCode(b, d));
  if (deps.length) out = out.filter((c) => deps.includes(c.dep));
  const regs = list(a.regions).map((r) => regionCode(b, r));
  if (regs.length) out = out.filter((c) => regs.includes(b.deps[c.dep][1]));
  const epci = norm(str(a.intercommunalite));
  if (epci) {
    const all = Object.entries(b.epcis);
    const exact = all.filter(([, n]) => norm(n) === epci);
    const codes = exact.length ? exact : all.filter(([, n]) => norm(n).includes(epci));
    if (!codes.length) throw new Error(`Intercommunalité inconnue : ${a.intercommunalite}`);
    if (codes.length > 1) notes.push(`Intercommunalités retenues : ${codes.slice(0, 8).map(([, n]) => n).join(', ')}${codes.length > 8 ? '…' : ''}`);
    const set = new Set(codes.map(([c]) => c));
    out = out.filter((c) => set.has(c.epci));
  }
  if (str(a.autour_de)) {
    centre = lieu(b, str(a.autour_de));
    if (centre.note) notes.push(centre.note);
    const max = num(a.rayon_km) ?? Infinity;
    const min = num(a.rayon_min_km) ?? 0;
    if (max < 0 || max < min) throw new Error('Rayon incorrect.');
    const c0 = centre;
    out = out.map((c) => ({ ...c, km: km(c0, c) })).filter((c) => c.km <= max && c.km >= min);
  } else if (num(a.rayon_km) != null) throw new Error('« rayon_km » demande aussi « autour_de ».');
  return { communes: out, centre, notes };
}

const ZONE = {
  autour_de: { type: 'string', description: 'Centre : commune (« Montpellier », « Saint-Denis (974) »), code INSEE ou « latitude, longitude ».' },
  rayon_km: { type: 'number', description: 'Rayon à vol d’oiseau autour du centre, en km.' },
  rayon_min_km: { type: 'number', description: 'Pour un anneau : distance minimale en km.' },
  communes: { type: 'array', items: { type: 'string' }, description: 'Communes précises (noms ou codes INSEE).' },
  departements: { type: 'array', items: { type: 'string' }, description: 'Codes ou noms de départements.' },
  regions: { type: 'array', items: { type: 'string' }, description: 'Noms de régions.' },
  intercommunalite: { type: 'string', description: 'Nom (ou partie du nom) d’une métropole, agglomération ou communauté de communes.' },
};

const densite = (c: Commune) => (c.ha ? c.pop / (c.ha / 100) : 0);
const TRIS: Record<string, (c: Trouvee) => number | string> = {
  population: (c) => c.pop,
  superficie: (c) => c.ha || NaN,
  densite: (c) => densite(c) || NaN,
  altitude: (c) => c.alt ?? NaN,
  distance: (c) => c.km ?? 0,
  nom: (c) => c.cle,
};

async function communes(a: Args) {
  const b = await base();
  const z = zone(b, a);
  let out = z.communes;
  const range = (f: (c: Trouvee) => number | null, lo?: number, hi?: number) => {
    if (lo == null && hi == null) return;
    out = out.filter((c) => {
      const v = f(c);
      return v != null && (lo == null || v >= lo) && (hi == null || v <= hi);
    });
  };
  range((c) => c.pop, num(a.population_min), num(a.population_max));
  range((c) => (c.ha ? c.ha / 100 : null), num(a.superficie_min_km2), num(a.superficie_max_km2));
  range((c) => (c.ha ? densite(c) : null), num(a.densite_min), num(a.densite_max));
  range((c) => c.alt, num(a.altitude_min), num(a.altitude_max));
  const has = norm(str(a.nom_contient));
  if (has) out = out.filter((c) => c.cle.includes(has));
  const starts = norm(str(a.nom_commence_par));
  if (starts) out = out.filter((c) => c.cle.startsWith(starts));
  const cp = str(a.code_postal);
  if (cp) out = out.filter((c) => c.cp.includes(cp));

  const tri = str(a.tri) || (z.centre ? 'distance' : 'population');
  const key = TRIS[tri];
  if (!key) throw new Error(`Tri inconnu : ${tri}`);
  const asc = a.ordre ? a.ordre === 'croissant' : tri === 'distance' || tri === 'nom';
  const cmp = (x: Trouvee, y: Trouvee) => {
    const [u, v] = [key(x), key(y)];
    if (Number.isNaN(u) || Number.isNaN(v)) return Number(Number.isNaN(u)) - Number(Number.isNaN(v)); // valeur inconnue : en dernier
    return (u < v ? -1 : u > v ? 1 : 0) * (asc ? 1 : -1);
  };
  const totaux = (l: Trouvee[]) => {
    const pop = l.reduce((s, c) => s + c.pop, 0);
    const connues = l.filter((c) => c.ha > 0);
    const km2 = connues.reduce((s, c) => s + c.ha, 0) / 100;
    return {
      communes: l.length,
      population: pop,
      superficie_km2: km2 ? round(km2) : null,
      habitants_par_km2: km2 ? round(connues.reduce((s, c) => s + c.pop, 0) / km2) : null,
      ...(connues.length < l.length ? { superficie_inconnue: `${l.length - connues.length} communes (outre-mer)` } : {}),
    };
  };
  const nomGroupe: Record<string, (c: Trouvee) => string> = {
    departement: (c) => `${b.deps[c.dep][0]} (${c.dep})`,
    region: (c) => b.regions[b.deps[c.dep][1]],
    intercommunalite: (c) => b.epcis[c.epci],
  };
  const groupes = (par: string) => {
    const g = new Map<string, Trouvee[]>();
    for (const c of out) {
      const k = nomGroupe[par](c);
      g.has(k) ? g.get(k)!.push(c) : g.set(k, [c]);
    }
    return [...g].map(([nom, l]) => ({ nom, ...totaux(l) })).sort((x, y) => y.communes - x.communes);
  };
  const par = str(a.grouper_par);
  if (par && !nomGroupe[par]) throw new Error(`Regroupement inconnu : ${par}`);
  const g = par ? groupes(par) : null;
  const limite = Math.min(100, Math.max(0, num(a.limite) ?? 15));
  return {
    source: `Liste des communes de France ${b.annee} (data.gouv.fr)`,
    ...(z.centre ? { centre: z.centre.nom, mesure: 'à vol d’oiseau, de mairie à mairie ; le centre est compté s’il est une commune' } : {}),
    ...(z.notes.length ? { notes: z.notes } : {}),
    total: totaux(out),
    ...(g ? { groupes: g.slice(0, 110), nombre_de_groupes: g.length } : {}),
    liste: [...out].sort(cmp).slice(0, limite).map((c) => ({
      nom: c.nom,
      code_insee: c.code,
      codes_postaux: c.cp.slice(0, 6).join(', '),
      departement: c.dep,
      intercommunalite: b.epcis[c.epci],
      population: c.pop,
      superficie_km2: c.ha ? c.ha / 100 : null,
      densite: c.ha ? round(densite(c)) : null,
      altitude_moyenne_m: c.alt,
      ...(c.km != null ? { distance_km: round(c.km) } : {}),
    })),
    ...(out.length > limite ? { liste_tronquee: `${limite} sur ${out.length}` } : {}),
  };
}

async function distances(a: Args) {
  const b = await base();
  const lieux = list(Array.isArray(a.lieux) ? a.lieux : null).map((l) => lieu(b, l));
  if (lieux.length < 2 || lieux.length > 12) throw new Error('Donnez une liste de 2 à 12 lieux.');
  const paires = [];
  for (let i = 0; i < lieux.length; i++) for (let j = i + 1; j < lieux.length; j++) paires.push({ de: lieux[i].nom, a: lieux[j].nom, km: round(km(lieux[i], lieux[j])) });
  return {
    mesure: 'à vol d’oiseau ; la route est plus longue',
    paires,
    trajet_dans_l_ordre_km: round(lieux.slice(1).reduce((s, l, i) => s + km(lieux[i], l), 0)),
    notes: lieux.map((l) => l.note).filter(Boolean),
  };
}

/* ------------------------------------------------------------ Permis (base officielle Sitadel) */

const DIDO = 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles';
const PERMIS: Record<string, { rid: string; titre: string; mesure?: [string, string] }> = {
  logements: { rid: '8b35affb-55fc-4c1f-915b-7750f974446a', titre: 'Permis créant des logements', mesure: ['NB_LGT_TOT_CREES', 'logements_crees'] },
  locaux: { rid: 'f8f0700f-806c-40a7-83b1-f21cf507e7c4', titre: 'Permis créant des locaux non résidentiels', mesure: ['SURF_LOC_CREEE', 'surface_creee_m2'] },
  amenager: { rid: '96883f50-538b-41f9-a059-c6eb97e6a23a', titre: "Permis d'aménager" },
  demolir: { rid: '1a9a2f0c-56fe-4e69-84a7-fbbda2121f02', titre: 'Permis de démolir' },
};
const MAX_OCTETS = 12_000_000;

/** Télécharge les colonnes utiles ; en période d'embargo, utilise l'édition précédente (comme le site). */
async function csv(rid: string, params: string, signal: AbortSignal): Promise<string> {
  const ask = async (m = '') => {
    for (let essai = 1; ; essai++) {
      const r = await fetch(`${DIDO}/${rid}/csv?${m ? `millesime=${m}&` : ''}withColumnName=true&withColumnDescription=false&withColumnUnit=false&${params}`, { signal });
      if (r.status !== 429 || essai === 4) return r;
      await r.body?.cancel(); // trop de demandes à la fois : on patiente
      await new Promise((ok) => setTimeout(ok, 1_500 * essai));
      signal.throwIfAborted();
    }
  };
  let r = await ask();
  if (r.status === 400 && /mill[ée]sime/i.test(await r.clone().text())) {
    const meta = await fetch(`${DIDO}/${rid}`, { signal });
    let [y, m] = String((await meta.json()).millesime ?? '').split('-').map(Number);
    for (let i = 0; i < 2 && !r.ok && y; i++) {
      [y, m] = m === 1 ? [y - 1, 12] : [y, m - 1];
      r = await ask(`${y}-${String(m).padStart(2, '0')}`);
    }
  }
  if (r.status === 429) throw new Error('La base officielle des permis est très sollicitée : réessayez dans une minute.');
  if (!r.ok || !r.body) throw new Error(`La base officielle des permis a répondu avec une erreur (${r.status}).`);
  const dec = new TextDecoder();
  let text = '';
  for await (const chunk of r.body) {
    text += dec.decode(chunk, { stream: true });
    if (text.length > MAX_OCTETS) throw new Error('Trop de permis pour un calcul immédiat : réduisez la zone ou la période.');
  }
  return text;
}

async function permis(a: Args, signal: AbortSignal) {
  const b = await base();
  const z = zone(b, a);
  if (z.communes.length === b.communes.length) throw new Error('Précisez une zone : commune, rayon, département, région ou intercommunalité.');
  if (!z.communes.length) throw new Error('Aucune commune dans cette zone.');
  const jour = (v: unknown, nom: string) => {
    const s = str(v);
    if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`« ${nom} » doit être au format AAAA-MM-JJ.`);
    return s;
  };
  const depuis = jour(a.depuis, 'depuis') || `${new Date().getFullYear() - 1}-01-01`;
  const jusqua = jour(a.jusqua, 'jusqua');
  const types = list(a.types).length ? list(a.types) : ['logements', 'locaux'];
  const par = str(a.grouper_par);
  if (par && !['commune', 'departement', 'annee', 'mois'].includes(par)) throw new Error(`Regroupement inconnu : ${par}`);

  // Départements entiers ou grande zone : on filtre par département, puis par commune ici.
  const codes = new Set(z.communes.map((c) => c.code));
  const deps = [...new Set(z.communes.map((c) => c.dep))];
  if (deps.length > 14) throw new Error('Zone trop grande pour un calcul immédiat : limitez-vous à une région ou à un rayon plus court.');
  const one = (k: string, l: string[]) => `${k}=${l.length === 1 ? `eq:${l[0]}` : `in:${l.join(',')}`}`;
  const filtre = codes.size <= 300 ? one('COMM', [...codes]) : one('DEP_CODE', deps);

  const resultats = await Promise.all(
    types.map(async (t) => {
      const p = PERMIS[t];
      if (!p) throw new Error(`Type inconnu : ${t}. Types : ${Object.keys(PERMIS).join(', ')}.`);
      const colonnes = ['COMM', 'DATE_REELLE_AUTORISATION', ...(p.mesure ? [p.mesure[0]] : [])];
      const text = await csv(p.rid, `${filtre}&DATE_REELLE_AUTORISATION=gte:${depuis}&columns=${colonnes.join(',')}`, signal);
      const [head, ...rows] = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map((l) => l.split(';').map((c) => c.replace(/^"|"$/g, '')));
      const [iC, iD, iM] = colonnes.map((c) => head?.indexOf(c) ?? -1);
      if (rows.length && (iC < 0 || iD < 0)) throw new Error('La base officielle a changé de format.');
      let n = 0;
      let mesure = 0;
      const g = new Map<string, [number, number]>();
      for (const r of rows) {
        const date = r[iD] ?? '';
        if (!codes.has(r[iC]) || (jusqua && date.slice(0, 10) > jusqua)) continue;
        const v = p.mesure ? Number(r[iM]) || 0 : 0;
        n++;
        mesure += v;
        if (!par) continue;
        const c = b.parCode.get(r[iC])!;
        const k = par === 'commune' ? `${c.nom} (${c.dep})` : par === 'departement' ? `${b.deps[c.dep][0]} (${c.dep})` : date.slice(0, par === 'annee' ? 4 : 7);
        const x = g.get(k) ?? [0, 0];
        g.set(k, [x[0] + 1, x[1] + v]);
      }
      const ligne = (nb: number, m: number) => ({ permis: nb, ...(p.mesure ? { [p.mesure[1]]: Math.round(m) } : {}) });
      const groupes = [...g].map(([nom, [x, y]]) => ({ nom, ...ligne(x, y) }));
      const temps = par === 'annee' || par === 'mois';
      groupes.sort((x, y) => (temps ? x.nom.localeCompare(y.nom) : y.permis - x.permis));
      return { type: p.titre, total: ligne(n, mesure), ...(par ? { groupes: temps ? groupes.slice(-60) : groupes.slice(0, 40), nombre_de_groupes: groupes.length } : {}) };
    }),
  );
  return {
    source: 'Base Sitadel, ministère de la Transition écologique',
    zone: { communes: z.communes.length, ...(z.centre ? { centre: z.centre.nom } : {}) },
    periode: `autorisations du ${depuis} ${jusqua ? `au ${jusqua}` : 'à la dernière édition publiée'}`,
    remarque: 'Les derniers mois sont incomplets : les mairies transmettent les permis avec retard. Un permis mixte peut figurer dans « logements » et dans « locaux ».',
    ...(z.notes.length ? { notes: z.notes } : {}),
    resultats,
  };
}

/* ------------------------------------------------------------ Calculs et dates */

const FONCTIONS: Record<string, (...n: number[]) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max,
  round: (x, d = 0) => round(x, d),
  sum: (...n) => n.reduce((s, x) => s + x, 0),
  mean: (...n) => n.reduce((s, x) => s + x, 0) / n.length,
  median: (...n) => {
    const s = [...n].sort((x, y) => x - y);
    return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
  },
};
const CONSTANTES: Record<string, number> = { pi: Math.PI, e: Math.E };

/** Calculatrice : lit l'expression elle-même, sans jamais exécuter de code. */
export function calculer(expr: string): number {
  if (expr.length > 2000) throw new Error('Expression trop longue.');
  const t = expr.replace(/\*\*/g, '^').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').match(/\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+|[a-z_]\w*|\S/gi) ?? [];
  let i = 0;
  let depth = 0;
  const eat = (x: string) => (t[i] === x ? (i++, true) : false);
  const need = (x: string) => {
    if (!eat(x)) throw new Error(`« ${x} » attendu dans : ${expr}`);
  };
  const somme = (): number => {
    if (++depth > 100) throw new Error('Expression trop imbriquée.');
    let v = produit();
    for (;;) {
      if (eat('+')) v += produit();
      else if (eat('-')) v -= produit();
      else return depth--, v;
    }
  };
  const produit = (): number => {
    let v = signe();
    for (;;) {
      if (eat('*')) v *= signe();
      else if (eat('/')) v /= signe();
      else if (eat('%')) v %= signe();
      else return v;
    }
  };
  const signe = (): number => {
    let s = 1;
    while (t[i] === '-' || t[i] === '+') if (t[i++] === '-') s = -s;
    const v = atome();
    return s * (eat('^') ? v ** signe() : v);
  };
  const atome = (): number => {
    const x = t[i++];
    if (x === '(') {
      const v = somme();
      need(')');
      return v;
    }
    if (x && /^[\d.]/.test(x) && Number.isFinite(Number(x))) return Number(x);
    const k = x?.toLowerCase() ?? '';
    if (Object.hasOwn(CONSTANTES, k)) return CONSTANTES[k];
    if (Object.hasOwn(FONCTIONS, k)) {
      need('(');
      const args = [somme()];
      while (eat(',') || eat(';')) args.push(somme());
      need(')');
      return FONCTIONS[k](...args);
    }
    throw new Error(`Expression illisible près de « ${x ?? 'la fin'} » : ${expr}`);
  };
  const v = somme();
  if (i < t.length) throw new Error(`Expression illisible près de « ${t[i]} » : ${expr}`);
  if (!Number.isFinite(v)) throw new Error(`Résultat impossible (division par zéro ?) : ${expr}`);
  return Number(v.toPrecision(14));
}

function dates(a: Args) {
  const lire = (v: unknown) => {
    const s = str(v);
    const d = new Date(`${s}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== s) throw new Error(`Date incorrecte : ${s || 'vide'} (format AAAA-MM-JJ).`);
    return d;
  };
  const dire = (d: Date) => ({ date: d.toISOString().slice(0, 10), en_clair: new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' }).format(d) });
  const debut = lire(a.date);
  if (str(a.jusqua)) {
    const fin = lire(a.jusqua);
    const jours = Math.round((+fin - +debut) / 864e5);
    let ouvres = 0;
    if (Math.abs(jours) <= 40_000) {
      const [x, y] = jours >= 0 ? [debut, fin] : [fin, debut];
      for (let d = +x; d < +y; d += 864e5) if (![0, 6].includes(new Date(d).getUTCDay())) ouvres++;
    }
    return { debut: dire(debut), fin: dire(fin), jours, semaines: round(jours / 7, 2), jours_du_lundi_au_vendredi: ouvres, remarque: 'Date de fin non comptée ; jours fériés non retirés.' };
  }
  const mois = Math.trunc(num(a.ajouter_mois) ?? 0);
  const d = new Date(debut);
  if (mois) {
    const j = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + mois);
    d.setUTCDate(Math.min(j, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  d.setUTCDate(d.getUTCDate() + Math.trunc(num(a.ajouter_jours) ?? 0));
  if (Number.isNaN(+d)) throw new Error('Date hors limites.');
  return dire(d);
}

/* ------------------------------------------------------------ Wikipédia */

async function wikipedia(a: Args, signal: AbortSignal) {
  const q = str(a.recherche).slice(0, 200);
  if (!q) throw new Error('Recherche vide.');
  const entier = a.article_entier === true || a.article_entier === 'true';
  const lang = a.langue === 'en' ? 'en' : 'fr';
  const p = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: q, gsrlimit: entier ? '1' : '4',
    prop: 'extracts|info', inprop: 'url', explaintext: '1', exlimit: entier ? '1' : '4', ...(entier ? {} : { exintro: '1' }),
  });
  const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?${p}`, { signal, headers: { 'User-Agent': 'assistant-recherche/1.0' } });
  if (!r.ok) throw new Error(`Wikipédia a répondu avec une erreur (${r.status}).`);
  const pages = ((await r.json()).query?.pages ?? []) as { index?: number; title: string; extract?: string; fullurl?: string; touched?: string }[];
  if (!pages.length) return { resultats: [], remarque: 'Aucun article. Essayez d’autres mots, ou langue = en.' };
  return {
    resultats: pages.sort((x, y) => (x.index ?? 0) - (y.index ?? 0)).map((x) => ({ titre: x.title, lien: x.fullurl, texte: (x.extract ?? '').slice(0, entier ? 20_000 : 1800) })),
  };
}

/* ------------------------------------------------------------ Liste des outils */

const OUTILS: Outil[] = [
  {
    name: 'communes',
    description:
      "Compte, filtre, classe et additionne les communes de France (population, superficie, densité, altitude moyenne, intercommunalité, code INSEE, code postal). Pour toute question du type : combien de communes à X km de Y, quelles sont les plus grandes, population d'une zone, code INSEE d'une commune, communes d'une métropole. « total » porte sur toutes les communes trouvées, « liste » sur les premières.",
    parameters: {
      type: 'object',
      properties: {
        ...ZONE,
        nom_contient: { type: 'string' },
        nom_commence_par: { type: 'string' },
        code_postal: { type: 'string', description: 'Code postal à 5 chiffres.' },
        population_min: { type: 'number' },
        population_max: { type: 'number' },
        superficie_min_km2: { type: 'number' },
        superficie_max_km2: { type: 'number' },
        densite_min: { type: 'number', description: 'Habitants par km².' },
        densite_max: { type: 'number' },
        altitude_min: { type: 'number', description: 'Altitude moyenne, en mètres.' },
        altitude_max: { type: 'number' },
        tri: { type: 'string', enum: Object.keys(TRIS) },
        ordre: { type: 'string', enum: ['croissant', 'decroissant'] },
        grouper_par: { type: 'string', enum: ['departement', 'region', 'intercommunalite'] },
        limite: { type: 'integer', description: 'Nombre de communes à lister (0 à 100, 15 par défaut).' },
      },
    },
    run: communes,
  },
  {
    name: 'distances',
    description: "Distances à vol d'oiseau entre des communes françaises ou des coordonnées « latitude, longitude ».",
    parameters: { type: 'object', properties: { lieux: { type: 'array', items: { type: 'string' }, description: '2 à 12 lieux.' } }, required: ['lieux'] },
    run: distances,
  },
  {
    name: 'statistiques_permis',
    description:
      "Compte les permis officiels (Sitadel) d'une zone et d'une période, avec les logements créés ou la surface créée, et les classe par commune, département, année ou mois. Pour les questions chiffrées sur les permis. Ne donne pas la liste des permis : pour une liste ou un fichier, utilise l'action [[PERMIS …]].",
    parameters: {
      type: 'object',
      properties: {
        ...ZONE,
        types: { type: 'array', items: { type: 'string', enum: Object.keys(PERMIS) }, description: 'Par défaut : logements et locaux.' },
        depuis: { type: 'string', description: 'AAAA-MM-JJ, inclus. Par défaut : 1er janvier de l’an dernier. Données depuis 2013.' },
        jusqua: { type: 'string', description: 'AAAA-MM-JJ, inclus.' },
        grouper_par: { type: 'string', enum: ['commune', 'departement', 'annee', 'mois'] },
      },
    },
    run: permis,
  },
  {
    name: 'calculer',
    description: `Calcul exact. Opérateurs + - * / % (reste) ^ et parenthèses, point décimal, fonctions ${Object.keys(FONCTIONS).join(', ')}, constantes pi et e. Angles en radians.`,
    parameters: { type: 'object', properties: { expressions: { type: 'array', items: { type: 'string' }, description: 'Ex. ["(1250*85)*1.2", "round(17/3, 2)"]' } }, required: ['expressions'] },
    run: (a) => {
      const l = Array.isArray(a.expressions) ? a.expressions.map(str) : [str(a.expressions)];
      if (l.length > 50) throw new Error('50 expressions au maximum.');
      return { resultats: l.map((x) => ({ expression: x, resultat: calculer(x) })) };
    },
  },
  {
    name: 'dates',
    description: 'Jour de la semaine, durée entre deux dates, ou date après un ajout de jours ou de mois (délais, échéances).',
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'AAAA-MM-JJ' },
        jusqua: { type: 'string', description: 'AAAA-MM-JJ : calcule la durée entre les deux dates.' },
        ajouter_jours: { type: 'integer' },
        ajouter_mois: { type: 'integer' },
      },
      required: ['date'],
    },
    run: dates,
  },
  {
    name: 'wikipedia',
    description:
      'Cherche dans Wikipédia : personnes, lieux, pays, histoire, sciences, entreprises, règles, faits récents. À utiliser pour vérifier un fait ou un chiffre dont tu n’es pas certain, ou qui a pu changer.',
    parameters: {
      type: 'object',
      properties: {
        recherche: { type: 'string', description: 'Quelques mots-clés.' },
        article_entier: { type: 'boolean', description: 'Lire le premier article en entier, si le résumé ne suffit pas.' },
        langue: { type: 'string', enum: ['fr', 'en'] },
      },
      required: ['recherche'],
    },
    run: wikipedia,
  },
];

export const DECLARATIONS = OUTILS.map(({ name, description, parameters }) => ({ name, description, parameters }));

/** Exécute un outil. Ne lève jamais d'erreur : l'IA reçoit l'explication. */
export async function executer(name: string, args: unknown, ms: number, signal: AbortSignal): Promise<Record<string, unknown>> {
  const o = OUTILS.find((x) => x.name === name);
  if (!o) return { erreur: `Outil inconnu : ${name}` };
  try {
    if (args != null && (typeof args !== 'object' || Array.isArray(args))) throw new Error('Arguments illisibles.');
    return (await o.run((args ?? {}) as Args, AbortSignal.any([signal, AbortSignal.timeout(Math.max(1, ms))]))) as Record<string, unknown>;
  } catch (e) {
    const err = e as Error;
    console.error('Outil', name, err.message);
    return { erreur: err.name === 'TimeoutError' ? 'Délai dépassé : réduisez la zone ou la période.' : err.name === 'TypeError' ? 'Service momentanément injoignable.' : err.message };
  }
}
