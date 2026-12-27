import type { WorkSheet } from 'xlsx';
import type { Results } from './types';
import { fmtDate } from './fr';

/**
 * Exports pour Excel. Un vrai fichier .xlsx : dans un CSV, Excel supprime le zéro initial des codes
 * (01004 → 1004) et arrondit les longs numéros de permis. Au-delà de MAX_XLSX lignes, on passe au CSV,
 * qui se construit sans saturer la mémoire.
 */
const MAX_XLSX = 100_000;

/** Échappement CSV avec point-virgule (Excel français). */
function cell(v: string): string {
  // Un texte qui commence par = + - @ serait exécuté comme une formule par Excel.
  const s = /^[=+\-@\t]/.test(v) && !/^[+-]?[\d\s.,]+%?$/.test(v) ? `'${v}` : v;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const numFr = (n: number) => (Number.isFinite(n) ? String(n).replace('.', ',') : '');

/** Propose un fichier au téléchargement. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// BOM UTF-8 : Excel reconnaît alors les accents
const saveCsv = (parts: string[], name: string) => saveBlob(new Blob(['\uFEFF', ...parts], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);

type Value = string | number | { date: number } | null;

async function saveXlsx(header: string[], rows: Value[][], widths: number[], name: string) {
  const X = await import('xlsx');
  const ws: WorkSheet = { '!cols': widths.map((wch) => ({ wch })) };
  const put = (r: number, c: number, v: Value) => {
    if (v === null || v === '') return;
    const ref = X.utils.encode_cell({ r, c });
    if (typeof v === 'string') ws[ref] = { t: 's', v };
    else if (typeof v === 'number') ws[ref] = { t: 'n', v };
    else {
      const { date: d } = v;
      ws[ref] = { t: 'n', v: Date.UTC(Math.floor(d / 10000), (Math.floor(d / 100) % 100) - 1, d % 100) / 86400000 + 25569, z: 'dd/mm/yyyy' };
    }
  };
  header.forEach((h, c) => put(0, c, h));
  rows.forEach((row, r) => row.forEach((v, c) => put(r + 1, c, v)));
  const last = { r: rows.length, c: header.length - 1 };
  ws['!ref'] = X.utils.encode_range({ s: { r: 0, c: 0 }, e: last });
  ws['!autofilter'] = { ref: ws['!ref'] };
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, 'Permis');
  const data = X.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;
  saveBlob(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`);
}

const LIST_HEADER = ['Code commune', "Date d'autorisation", 'Type / fichier', 'N° de permis', 'Demandeur', 'SIREN', 'Logements créés', 'Surface créée (m²)'];
const num = (n: number) => (Number.isFinite(n) ? n : null);

/** `name` : sans extension. */
export async function exportList(r: Results, order: Uint32Array, name: string) {
  if (order.length <= MAX_XLSX) {
    const rows = Array.from(order, (i): Value[] => [
      r.code[i], { date: r.date[i] }, r.labels[r.file[i]] || '', r.num[i], r.dem[i], r.siren[i], num(r.lgt[i]), num(r.surf[i]),
    ]);
    return saveXlsx(LIST_HEADER, rows, [14, 18, 24, 18, 36, 12, 16, 18], name);
  }
  // Les lignes sont regroupées par paquets pour ne pas créer une chaîne géante.
  const parts: string[] = [LIST_HEADER.join(';') + '\r\n'];
  let buf: string[] = [];
  for (const i of order) {
    buf.push(
      [
        cell(r.code[i]), fmtDate(r.date[i]), cell(r.labels[r.file[i]] || ''), cell(r.num[i]),
        cell(r.dem[i]), cell(r.siren[i]), numFr(r.lgt[i]), numFr(r.surf[i]),
      ].join(';'),
    );
    if (buf.length === 20000) {
      parts.push(buf.join('\r\n') + '\r\n');
      buf = [];
    }
  }
  if (buf.length) parts.push(buf.join('\r\n') + '\r\n');
  saveCsv(parts, name);
}

export async function exportGroups(codes: string[], counts: Uint32Array, latest: Int32Array, order: Uint32Array, name: string) {
  const rows = Array.from(order, (i): Value[] => [codes[i], counts[i], { date: latest[i] }]);
  return saveXlsx(['Code commune', 'Nombre de permis', 'Dernière autorisation'], rows, [14, 18, 20], name);
}

/** Tableau quelconque (cellules en texte) : les nombres deviennent de vrais nombres, les codes restent du texte. */
export async function exportRows(rows: string[][], name: string) {
  const value = (raw: string): Value => {
    const v = raw.trim();
    const compact = v.replace(/[\s\u00A0\u202F]/g, '');
    const grouped = /^-?\d{1,3}([\s\u00A0\u202F]\d{3})+(,\d+)?$/.test(v);
    // « 12145 » ou « 01004 » : probablement un code, on n'y touche pas ; « 1 389 », « 26 » ou « 3,5 » : un nombre
    if (grouped || /^-?(0|[1-9]\d{0,3})(,\d+)?$/.test(compact)) return Number(compact.replace(',', '.'));
    return v;
  };
  const [head = [], ...body] = rows;
  const widths = head.map((h, c) => Math.min(50, Math.max(h.length, ...body.map((r) => (r[c] ?? '').length)) + 2));
  return saveXlsx(head.map((h) => h.trim()), body.map((r) => r.map(value)), widths, name);
}

/** Tous les permis d'un résultat, du plus récent au plus ancien. */
export async function exportResultsByDate(r: Results, name: string) {
  const order = new Uint32Array(r.code.length);
  for (let i = 0; i < order.length; i++) order[i] = i;
  order.sort((a, b) => r.date[b] - r.date[a] || (r.code[a] < r.code[b] ? -1 : 1));
  return exportList(r, order, name);
}
