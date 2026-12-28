import { useMemo } from 'react';
import { ChatPanel, type AnalyzeTabular, type ChatState } from './Chat';
import { pickGreeting } from '../lib/greetings';
import type { OfficialQuery } from '../lib/officiel';

/** Page du chat : une phrase d'accueil et le champ au centre, puis la conversation. */
export function HomeGreeting({
  prenom,
  chat,
  analyzeTabular,
  workspaceContext,
  onOpenFiles,
}: {
  prenom: string;
  chat: ChatState;
  analyzeTabular: AnalyzeTabular;
  workspaceContext: string | null;
  onOpenFiles: (files: File[], query?: OfficialQuery) => void;
}) {
  // nouvelle phrase d'accueil à chaque nouvelle conversation
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const greeting = useMemo(() => pickGreeting(prenom), [chat.epoch, prenom]);
  const chatting = chat.messages.length > 0;

  return (
    <main className={`flex flex-1 flex-col items-center px-4 sm:px-8 ${chatting ? 'pt-4' : ''}`}>
      {/* le bloc est légèrement au-dessus du milieu : la mention du bas équilibre la page */}
      {!chatting && <div className="flex-[5]" />}
      <div className={`flex w-full max-w-3xl flex-col ${chatting ? 'flex-1' : ''}`}>
        {!chatting && (
          <h1 className="text-center font-display text-[1.65rem] leading-tight font-normal text-balance text-white sm:text-[1.8rem]">
            {greeting.pieces.map((p) => p.text).join('')}
          </h1>
        )}
        <ChatPanel chat={chat} analyzeTabular={analyzeTabular} workspaceContext={workspaceContext} onOpenFiles={onOpenFiles} />
      </div>
      {!chatting && (
        <div className="flex flex-[6] flex-col justify-end">
          <p className="mx-auto max-w-xl pt-6 pb-4 text-center text-xs leading-5 text-pretty text-muted">
            L’assistant peut se tromper. Les fichiers de permis (CSV, Excel) sont analysés sur votre appareil : seuls des totaux sont
            envoyés. Les autres fichiers joints sont transmis au service d’IA.
          </p>
        </div>
      )}
    </main>
  );
}
