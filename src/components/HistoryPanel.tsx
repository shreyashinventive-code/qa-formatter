import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Image as ImageIcon,
  MessageSquare,
  PlusCircle,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { HistoryEntry } from '../types/ticket';
import { copyConnectedTicketToClipboard, serializeTicketsWhatsApp } from '../utils/formatters';

interface HistoryPanelProps {
  entries: HistoryEntry[];
  onRestore: (entry: HistoryEntry) => void;
  onRemoveEntry: (id: string) => void;
  onClearHistory: () => void;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  entries,
  onRestore,
  onRemoveEntry,
  onClearHistory,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const markCopied = (key: string) => {
    setCopyError(null);
    setCopiedId(key);
    setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 2000);
  };

  const handleCopyWhatsApp = async (entry: HistoryEntry) => {
    const text = serializeTicketsWhatsApp(entry.tickets);
    try {
      await navigator.clipboard.writeText(text);
      markCopied(`wa-${entry.id}`);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      markCopied(`wa-${entry.id}`);
    }
  };

  const handleCopyBoth = async (entry: HistoryEntry) => {
    const mediaItems = entry.tickets.flatMap((t) => t.media ?? []);
    if (mediaItems.length === 0) return;
    try {
      await copyConnectedTicketToClipboard(mediaItems, entry.tickets);
      markCopied(`both-${entry.id}`);
    } catch (err: unknown) {
      setCopyError(
        err instanceof Error ? err.message : 'Unable to copy connected Screenshot + Draft.'
      );
    }
  };

  return (
    <section
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      aria-label="Recent formatting history"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Recent History</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically retains your last {Math.max(5, entries.length)} formatted ticket entries across refreshes
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {entries.length} saved
          </span>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-red-600 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear History
            </button>
          )}
        </div>
      </div>

      {copyError && (
        <div className="mx-5 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
          {copyError}
        </div>
      )}

      {entries.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <p className="text-sm font-medium text-slate-700">No history entries yet</p>
          <p className="text-xs text-slate-500 mt-1">
            Each time you format a ticket, it is recorded here so at least 5 recent entries stay available.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {entries.map((entry, idx) => {
            const firstTicket = entry.tickets[0];
            const isDefect = firstTicket?.type === 'Issue / Defect';
            const firstImage = entry.tickets
              .flatMap((t) => t.media ?? [])
              .find((m) => !m.mimeType.startsWith('video/'));

            return (
              <div
                key={entry.id}
                className="px-5 py-4 flex items-start justify-between gap-4 flex-wrap hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {firstImage && (
                    <img
                      src={firstImage.dataUrl}
                      alt={firstImage.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-16 h-12 rounded-md object-cover border border-slate-200 bg-slate-100 shrink-0 mt-0.5"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs flex-wrap">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        #{entries.length - idx}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      {firstTicket && (
                        <>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              isDefect ? 'text-red-700' : 'text-teal-700'
                            }`}
                          >
                            {isDefect ? (
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{firstTicket.type}</span>
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-medium text-slate-800 truncate max-w-[260px]">
                            {firstTicket.module}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                        </>
                      )}
                      <span className="font-mono tabular-nums text-slate-500">
                        {entry.tickets.length} {entry.tickets.length === 1 ? 'ticket' : 'tickets'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatTimestamp(entry.createdAt)}
                      </span>
                    </div>

                    {firstTicket && (
                      <p className="text-xs text-slate-600 mt-1.5 line-clamp-2 leading-relaxed">
                        {firstTicket.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {firstImage && (
                    <button
                      type="button"
                      onClick={() => handleCopyBoth(entry)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedId === `both-${entry.id}` ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied Both</span>
                        </>
                      ) : (
                        <>
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Copy Both</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleCopyWhatsApp(entry)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedId === `wa-${entry.id}` ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-teal-700" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onRestore(entry)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveEntry(entry.id)}
                    aria-label="Remove history entry"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
