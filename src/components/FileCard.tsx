import { forwardRef, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FIELD_LABELS, OPTIONAL_FIELDS, type FieldKey, type InspectResult, type Mapping } from '../lib/types';
import { fmtBytes } from '../lib/fr';
import { Icon } from './Icon';

export interface FileEntry {
  id: string;
  file: File;
  status: 'inspecting' | 'ready' | 'error';
  info?: InspectResult;
  mapping: Mapping;
}

/** Une teinte par type de permis : seule exception à la couleur d'accent unique. */
const KIND_COLORS: Record<string, string> = {
  Logements: 'bg-sky-400/12 text-sky-200',
  'Locaux non résidentiels': 'bg-orange-400/12 text-orange-200',
  "Permis d'aménager": 'bg-emerald-400/12 text-emerald-200',
  'Permis de démolir': 'bg-rose-400/12 text-rose-200',
  Autre: 'bg-white/8 text-muted',
};
export const kindClass = (k: string) => KIND_COLORS[k] || KIND_COLORS.Autre;

const ENC: Record<string, string> = { 'utf-8': 'UTF-8', 'windows-1252': 'Latin-1', Excel: 'Excel' };
const DELIM: Record<string, string> = { ';': 'point-virgule', ',': 'virgule', '\t': 'tabulation', '|': 'barre' };

interface Props {
  entry: FileEntry;
  index: number;
  onRemove: () => void;
  onMapping: (m: Mapping) => void;
}

export const FileCard = forwardRef<HTMLLIElement, Props>(function FileCard({ entry, index, onRemove, onMapping }, ref) {
  const { info, mapping } = entry;
  const ok = mapping.commune != null && mapping.date != null;
  const [editing, setEditing] = useState(false);
  // Colonnes non reconnues : les menus restent ouverts jusqu'à « Valider », même une fois commune + date choisies.
  useEffect(() => {
    if (entry.status === 'ready' && (entry.info?.mapping.commune == null || entry.info?.mapping.date == null)) setEditing(true);
  }, [entry.status, entry.info]);
  const showPickers = entry.status === 'ready' && (!ok || editing);

  return (
    <motion.li
      ref={ref}
      layout
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ duration: 0.25, delay: index * 0.04 }}
      className="min-w-0 rounded-xl border border-white/8 bg-raised p-4"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="max-w-full truncate font-medium text-white" title={entry.file.name}>
              {entry.file.name}
            </span>
            {info && (
              <span className={`rounded-md px-2 py-0.5 text-xs ${kindClass(info.kind)}`}>{info.kind}</span>
            )}
          </div>
          <div className="mt-1 text-xs text-muted">
            {fmtBytes(entry.file.size)}
            {info && !info.error && (
              <>
                {' · '}
                {ENC[info.encoding] || info.encoding}
                {info.delimiter && ` · séparateur ${DELIM[info.delimiter] || info.delimiter}`}
                {` · ${info.headers.length} colonnes`}
              </>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="btn-icon -mt-1 -mr-1 shrink-0"
          aria-label={`Retirer ${entry.file.name}`}
          title="Retirer ce fichier"
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="mt-3">
        {entry.status === 'inspecting' && <p className="text-sm text-muted">Lecture des colonnes…</p>}
        {entry.status === 'error' && <p className="text-sm text-danger">{info?.error || 'Fichier illisible.'}</p>}
        {entry.status === 'ready' && ok && !editing && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className="flex items-center gap-1.5 text-fg">
              <Icon name="check" className="size-4 text-accent" /> Colonnes reconnues
            </span>
            <span title={(['commune', 'date', ...OPTIONAL_FIELDS] as FieldKey[]).filter((k) => mapping[k] != null).map((k) => `${FIELD_LABELS[k]} : ${info!.headers[mapping[k]!]}`).join('\n')}>
              {[info!.headers[mapping.commune!], info!.headers[mapping.date!]].join(', ')}
              {(() => {
                const n = OPTIONAL_FIELDS.filter((k) => mapping[k] != null).length;
                return n ? ` et ${n} autre${n > 1 ? 's' : ''}` : '';
              })()}
            </span>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="cursor-pointer underline decoration-white/30 underline-offset-4 hover:text-white"
            >
              Modifier
            </button>
          </div>
        )}
        <AnimatePresence initial={false}>
          {showPickers && info && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              {!ok && (
                <p className="mb-3 text-sm text-danger">
                  Colonnes non reconnues : choisissez la colonne du code commune et celle de la date d'autorisation.
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {(['commune', 'date', ...OPTIONAL_FIELDS] as FieldKey[]).map((k) => (
                  <label key={k} className="block text-xs text-muted">
                    <span className={k === 'commune' || k === 'date' ? 'font-semibold text-fg' : ''}>
                      {FIELD_LABELS[k]}
                      {(k === 'commune' || k === 'date') && ' *'}
                    </span>
                    <select
                      className="field mt-1 text-sm"
                      value={mapping[k] ?? ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        const next = { ...mapping };
                        if (v === '') delete next[k];
                        else next[k] = Number(v);
                        onMapping(next);
                      }}
                    >
                      <option value="">— aucune —</option>
                      {info.headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `Colonne ${i + 1}`}
                          {info.sample[0]?.[i] ? `  (ex. ${String(info.sample[0][i]).slice(0, 24)})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              {ok && (
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="btn btn-ghost btn-sm mt-3"
                >
                  Valider ces colonnes
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.li>
  );
});
