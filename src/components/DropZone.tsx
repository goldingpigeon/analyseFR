import { useRef, useState } from 'react';
import { Icon } from './Icon';

const ACCEPT = /\.(csv|txt|tsv|xlsx|xls|xlsm)$/i;

export function DropZone({ onFiles, onSample, compact }: { onFiles: (files: File[], rejected: string[]) => void; onSample: () => void; compact: boolean }) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  const take = (list: FileList | null) => {
    if (!list?.length) return;
    const all = Array.from(list);
    onFiles(all.filter((f) => ACCEPT.test(f.name)), all.filter((f) => !ACCEPT.test(f.name)).map((f) => f.name));
  };

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        take(e.dataTransfer.files);
      }}
      className={`flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed px-5 text-center transition-colors ${compact ? 'py-6' : 'py-12'} ${
        over ? 'border-accent bg-accent/10' : 'border-white/20 bg-ink/50'
      }`}
    >
      <div>
        <p className="font-medium text-white">{over ? 'Lâchez vos fichiers ici' : compact ? 'Ajouter d’autres fichiers' : 'Déposez vos fichiers de permis ici'}</p>
        <p className="mt-1 text-sm text-muted">CSV ou Excel, jusqu’à environ 1 Go. Ils sont lus sur votre appareil, jamais envoyés.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => input.current?.click()}>
          <Icon name="upload" /> Choisir des fichiers
        </button>
        {!compact && (
          <button type="button" className="btn btn-quiet" onClick={onSample}>
            Essayer avec un exemple
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        multiple
        aria-label="Choisir des fichiers CSV ou Excel"
        accept=".csv,.txt,.tsv,.xlsx,.xls,.xlsm,text/csv"
        className="hidden"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
