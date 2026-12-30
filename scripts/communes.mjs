// Prépare supabase/functions/assistant/communes.json (toutes les communes de France, pour les outils de l'assistant).
// Source : « Liste des communes de France », data.gouv.fr (Licence Ouverte 2.0), fichier csv.gz de l'année.
// Codes postaux : paquet npm @etalab/decoupage-administratif (data/communes.json), plus fiables que ceux du premier fichier.
// À relancer une fois par an :  node scripts/communes.mjs communes-france-2026.csv.gz 2026 communes.json
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const [file, annee, etalab] = process.argv.slice(2);
if (!file || !/^\d{4}$/.test(annee ?? '') || !etalab) throw new Error('Usage : node scripts/communes.mjs <fichier.csv.gz> <année> <communes.json>');

function parse(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(cell), (cell = '');
    else if (c === '\n') row.push(cell.replace(/\r$/, '')), rows.push(row), (row = []), (cell = '');
    else cell += c;
  }
  return rows;
}
const [head, ...rows] = parse(gunzipSync(readFileSync(file)).toString('utf8').replace(/^\uFEFF/, ''));
const col = (r, name) => {
  const i = head.indexOf(name);
  if (i < 0) throw new Error(`Colonne absente : ${name}`);
  return r[i];
};
const postal = new Map(JSON.parse(readFileSync(etalab, 'utf8')).filter((c) => c.type === 'commune-actuelle').map((c) => [c.code, (c.codesPostaux ?? []).join(' ')]));
const deps = {}, regions = {}, epcis = {};
// Sans position dans l'édition 2026 : altitude, latitude et longitude reprises de l'édition 2025.
const MANQUANTES = {
  '12218': [478, 44.599, 2.4],
  '14581': [114, 49.105, -0.707],
  '15171': [871, 45.126, 2.979],
  '49126': [60, 47.334, -1.207],
  '69114': [284, 45.966, 4.669],
};
const lignes = rows.map((r) => {
  const g = (n) => col(r, n);
  regions[g('reg_code')] = g('reg_nom');
  deps[g('dep_code')] = [g('dep_nom'), g('reg_code')];
  epcis[g('epci_code')] = g('epci_nom');
  const [alt0, lat0, lon0] = MANQUANTES[g('code_insee')] ?? ['', '', ''];
  const lat = g('latitude_mairie') || g('latitude_centre') || lat0, lon = g('longitude_mairie') || g('longitude_centre') || lon0;
  const n = (v) => (v === '' ? '' : String(Math.round(Number(v))));
  return [g('code_insee'), g('nom_standard'), postal.get(g('code_insee')) ?? '', g('dep_code'), g('epci_code'), n(g('population')), n(g('superficie_hectare')), n(g('altitude_moyenne') || alt0), lat, lon].join('|');
});
if (lignes.length < 34_000 || lignes.some((l) => l.split('|').length !== 10 || !Number(l.split('|')[8]))) throw new Error('Fichier inattendu');
writeFileSync(new URL('../supabase/functions/assistant/communes.json', import.meta.url), JSON.stringify({ annee, regions, deps, epcis, lignes: lignes.join('\n') }) + '\n');
console.log(`${lignes.length} communes`);
