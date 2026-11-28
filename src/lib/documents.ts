/**
 * Transforme une réponse de l'assistant (Markdown) en vrai document PDF ou Word (.docx),
 * entièrement dans le navigateur. Les bibliothèques ne sont chargées qu'au premier clic.
 */
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { Root, RootContent, PhrasingContent, ListItem, Table } from 'mdast';

/** Retire ce qui n'a rien à faire dans un document : rappel « téléchargez en PDF / Word », emojis et symboles non imprimables. */
export function cleanForDoc(md: string): string {
  return md
    .split('\n')
    .filter((l) => !/(⬇|télécharg).{0,60}\b(pdf|word)\b/i.test(l))
    .join('\n')
    .replace(/[\p{Extended_Pictographic}\u2B00-\u2BFF\uFE0F]/gu, '')
    .trim();
}

const parse = (md: string) => unified().use(remarkParse).use(remarkGfm).parse(cleanForDoc(md)) as Root;

/** Titre du document : premier titre « # », sinon la première ligne. */
export function docTitle(md: string): string {
  const h = md.match(/^\s*#{1,2}\s+(.+)$/m)?.[1] ?? md.split('\n').find((l) => l.trim())?.replace(/[#*_`>]/g, '') ?? 'Document';
  return h.trim().slice(0, 90) || 'Document';
}

export function fileName(title: string, ext: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);
  return `${slug || 'document'}.${ext}`;
}

function plain(nodes: PhrasingContent[]): string {
  return nodes
    .map((n) => ('value' in n ? n.value : 'children' in n ? plain(n.children as PhrasingContent[]) : n.type === 'break' ? '\n' : ''))
    .join('');
}

/* ================================================================== PDF */

type Pdf = Record<string, unknown> | string;

function pdfInline(nodes: PhrasingContent[], style: { bold?: boolean; italics?: boolean } = {}): Pdf[] {
  const out: Pdf[] = [];
  for (const n of nodes) {
    switch (n.type) {
      case 'text':
        out.push({ text: n.value, ...style });
        break;
      case 'strong':
        out.push(...pdfInline(n.children, { ...style, bold: true }));
        break;
      case 'emphasis':
        out.push(...pdfInline(n.children, { ...style, italics: true }));
        break;
      case 'delete':
        out.push({ text: plain(n.children), decoration: 'lineThrough', ...style });
        break;
      case 'inlineCode':
        out.push({ text: n.value, background: '#eeeeee', ...style });
        break;
      case 'link':
        out.push({ text: plain(n.children) || n.url, link: n.url, color: '#1a56db', decoration: 'underline', ...style });
        break;
      case 'break':
        out.push({ text: '\n' });
        break;
      default:
        if ('children' in n) out.push(...pdfInline(n.children as PhrasingContent[], style));
        else if ('value' in n) out.push({ text: String(n.value), ...style });
    }
  }
  return out;
}

function pdfBlock(n: RootContent): Pdf | null {
  switch (n.type) {
    case 'heading':
      return { text: pdfInline(n.children), style: `h${Math.min(n.depth, 3)}` };
    case 'paragraph':
      return { text: pdfInline(n.children), margin: [0, 0, 0, 8] };
    case 'list': {
      const items = n.children.map((li: ListItem) => {
        const parts = li.children.map(pdfBlock).filter(Boolean) as Pdf[];
        return parts.length === 1 ? parts[0] : { stack: parts };
      });
      return { [n.ordered ? 'ol' : 'ul']: items, margin: [0, 0, 0, 8] };
    }
    case 'table': {
      const t = n as Table;
      const body = t.children.map((row, r) => row.children.map((c) => ({ text: pdfInline(c.children), bold: r === 0, fontSize: 9.5 })));
      const cols = Math.max(...body.map((r) => r.length));
      for (const r of body) while (r.length < cols) r.push({ text: [], bold: false, fontSize: 9.5 });
      return { table: { headerRows: 1, widths: Array(cols).fill('*'), body }, layout: 'lightHorizontalLines', margin: [0, 4, 0, 10] };
    }
    case 'code':
      return {
        table: { widths: ['*'], body: [[{ text: n.value, fontSize: 8.5, preserveLeadingSpaces: true }]] },
        layout: { fillColor: () => '#f3f3f3', hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 8, paddingRight: () => 8, paddingTop: () => 6, paddingBottom: () => 6 },
        margin: [0, 2, 0, 10],
      };
    case 'blockquote':
      return { stack: n.children.map(pdfBlock).filter(Boolean) as Pdf[], margin: [12, 0, 0, 8], color: '#555555', italics: true };
    case 'thematicBreak':
      return { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#cccccc' }], margin: [0, 6, 0, 10] };
    default:
      return null;
  }
}

export async function downloadPdf(md: string, title = docTitle(md)) {
  const [{ default: pdfMake }, vfsMod] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
  const pm = pdfMake as unknown as {
    addVirtualFileSystem: (v: unknown) => void;
    addFonts: (f: unknown) => void;
    createPdf: (d: unknown) => { download: (name: string) => Promise<void> };
  };
  pm.addVirtualFileSystem((vfsMod as { default?: unknown }).default ?? vfsMod);
  pm.addFonts({ Roboto: { normal: 'Roboto-Regular.ttf', bold: 'Roboto-Medium.ttf', italics: 'Roboto-Italic.ttf', bolditalics: 'Roboto-MediumItalic.ttf' } });
  const date = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const content = parse(md).children.map(pdfBlock).filter(Boolean);
  await pm
    .createPdf({
      info: { title },
      pageSize: 'A4',
      pageMargins: [48, 56, 48, 56],
      defaultStyle: { font: 'Roboto', fontSize: 10.5, lineHeight: 1.25 },
      styles: {
        h1: { fontSize: 20, bold: true, margin: [0, 0, 0, 10] },
        h2: { fontSize: 14.5, bold: true, margin: [0, 10, 0, 6] },
        h3: { fontSize: 12, bold: true, margin: [0, 8, 0, 4] },
      },
      footer: (page: number, pages: number) => ({
        columns: [
          { text: date, fontSize: 8, color: '#888888' },
          { text: `${page} / ${pages}`, alignment: 'right', fontSize: 8, color: '#888888' },
        ],
        margin: [48, 16, 48, 0],
      }),
      content,
    })
    .download(fileName(title, 'pdf'));
}

/* ================================================================== Word */

export async function downloadDocx(md: string, title = docTitle(md)) {
  const d = await import('docx');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table: DTable, TableRow, TableCell, WidthType, ExternalHyperlink, ShadingType } = d;
  type Run = InstanceType<typeof TextRun> | InstanceType<typeof ExternalHyperlink>;

  const runs = (nodes: PhrasingContent[], s: { bold?: boolean; italics?: boolean } = {}): Run[] =>
    nodes.flatMap((n): Run[] => {
      switch (n.type) {
        case 'text':
          return [new TextRun({ text: n.value, ...s })];
        case 'strong':
          return runs(n.children, { ...s, bold: true });
        case 'emphasis':
          return runs(n.children, { ...s, italics: true });
        case 'inlineCode':
          return [new TextRun({ text: n.value, font: 'Consolas', ...s })];
        case 'link':
          return [new ExternalHyperlink({ link: n.url, children: [new TextRun({ text: plain(n.children) || n.url, style: 'Hyperlink', ...s })] })];
        case 'break':
          return [new TextRun({ text: '', break: 1 })];
        default:
          return 'children' in n ? runs(n.children as PhrasingContent[], s) : 'value' in n ? [new TextRun({ text: String(n.value), ...s })] : [];
      }
    });

  const HEAD = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
  type Block = InstanceType<typeof Paragraph> | InstanceType<typeof DTable>;

  const blocks = (n: RootContent, level = 0): Block[] => {
    switch (n.type) {
      case 'heading':
        return [new Paragraph({ heading: HEAD[Math.min(n.depth, 3) - 1], children: runs(n.children) })];
      case 'paragraph':
        return [new Paragraph({ children: runs(n.children), spacing: { after: 120 } })];
      case 'list':
        return n.children.flatMap((li: ListItem, i) =>
          li.children.flatMap((c, j) => {
            if (c.type === 'paragraph') {
              const prefix = n.ordered && j === 0 ? [new TextRun({ text: `${(n.start ?? 1) + i}. ` })] : [];
              return [
                new Paragraph({
                  children: [...prefix, ...runs(c.children)],
                  ...(n.ordered ? { indent: { left: 360 * (level + 1) } } : { bullet: { level } }),
                }),
              ];
            }
            return blocks(c as RootContent, level + 1);
          }),
        );
      case 'table': {
        const t = n as Table;
        return [
          new DTable({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: t.children.map(
              (row, r) =>
                new TableRow({
                  tableHeader: r === 0,
                  children: row.children.map(
                    (c) =>
                      new TableCell({
                        shading: r === 0 ? { type: ShadingType.CLEAR, color: 'auto', fill: 'EEEEEE' } : undefined,
                        children: [new Paragraph({ children: runs(c.children, r === 0 ? { bold: true } : {}) })],
                      }),
                  ),
                }),
            ),
          }),
          new Paragraph({ text: '' }),
        ];
      }
      case 'code':
        return n.value.split('\n').map((line) => new Paragraph({ children: [new TextRun({ text: line, font: 'Consolas', size: 18 })] }));
      case 'blockquote':
        return n.children.flatMap((c) => blocks(c, level));
      case 'thematicBreak':
        return [new Paragraph({ text: '', border: { bottom: { color: 'CCCCCC', space: 1, style: 'single', size: 6 } } })];
      default:
        return [];
    }
  };

  const doc = new Document({
    title,
    creator: 'Assistant',
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{ children: parse(md).children.flatMap((n) => blocks(n)) }],
  });
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(title, 'docx');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
