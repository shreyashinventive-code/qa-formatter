import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  MessageSquare,
  PlusCircle,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Video,
} from 'lucide-react';
import type { FormattedTicket, TicketMediaItem, TicketType } from '../types/ticket';
import {
  BASIC_FORMAT_TEMPLATE,
  BASIC_FORMAT_WHATSAPP,
  copyConnectedTicketToClipboard,
  copyImageToClipboard,
  downloadConnectedTicketPng,
  downloadMediaItem,
  exportTicketsToCsv,
  serializeSingleTicketMarkdown,
  serializeSingleTicketWhatsApp,
  serializeTicketsMarkdown,
  serializeTicketsWhatsApp,
  shareWithMedia,
} from '../utils/formatters';

export type OutputTab = 'markdown' | 'structured' | 'table';
type CopyFormatMode = 'whatsapp' | 'markdown';

interface TicketOutputPaneProps {
  tickets: FormattedTicket[];
  activeTab: OutputTab;
  onTabChange: (tab: OutputTab) => void;
  isLoading: boolean;
  onUpdateTicket: (id: string, patch: Partial<FormattedTicket>) => void;
  onRemoveTicket: (id: string) => void;
  onClearAll: () => void;
  onRefresh?: () => void;
  canRefresh?: boolean;
}

export const TicketOutputPane: React.FC<TicketOutputPaneProps> = ({
  tickets,
  activeTab,
  onTabChange,
  isLoading,
  onUpdateTicket,
  onRemoveTicket,
  onClearAll,
  onRefresh,
  canRefresh = false,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copyFormat, setCopyFormat] = useState<CopyFormatMode>('whatsapp');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TicketType>('ALL');

  const fullMarkdown = useMemo(() => serializeTicketsMarkdown(tickets), [tickets]);
  const fullWhatsApp = useMemo(() => serializeTicketsWhatsApp(tickets), [tickets]);

  const uniqueAttachedMedia = useMemo(() => {
    const map = new Map<string, TicketMediaItem>();
    for (const ticket of tickets) {
      if (ticket.media) {
        for (const item of ticket.media) {
          if (!map.has(item.id)) {
            map.set(item.id, item);
          }
        }
      }
    }
    return Array.from(map.values());
  }, [tickets]);

  const hasAttachedImages = uniqueAttachedMedia.some((m) => !m.mimeType.startsWith('video/'));

  const activePreviewText =
    tickets.length === 0
      ? copyFormat === 'whatsapp'
        ? BASIC_FORMAT_WHATSAPP.trimEnd()
        : BASIC_FORMAT_TEMPLATE.trimEnd()
      : copyFormat === 'whatsapp'
        ? fullWhatsApp
        : fullMarkdown;

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (typeFilter !== 'ALL' && t.type !== typeFilter) return false;
      if (!q) return true;
      return (
        t.srNo.toLowerCase().includes(q) ||
        t.module.toLowerCase().includes(q) ||
        t.url.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [tickets, searchQuery, typeFilter]);

  const markCopied = (key: string, notice?: string) => {
    setCopyError(null);
    setCopiedId(key);
    setStatusNotice(notice ?? null);
    setTimeout(() => {
      setCopiedId((curr) => (curr === key ? null : curr));
      setStatusNotice((curr) => (curr === notice ? null : curr));
    }, 2600);
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      markCopied(key);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      markCopied(key);
    }
  };

  const handleCopyScreenshot = async (item: TicketMediaItem, key: string) => {
    setCopyError(null);
    try {
      await copyImageToClipboard(item.dataUrl);
      markCopied(key);
    } catch (err: unknown) {
      setCopyError(err instanceof Error ? err.message : 'Unable to copy screenshot to clipboard.');
    }
  };

  const handleCopyBothCombined = async (
    mediaItems: TicketMediaItem[],
    ticketList: FormattedTicket[],
    key: string
  ) => {
    setCopyError(null);
    try {
      await copyConnectedTicketToClipboard(mediaItems, ticketList);
      markCopied(
        key,
        'Connected Screenshot + Draft copied to clipboard — press Ctrl+V in WhatsApp to paste both together.'
      );
    } catch (err: unknown) {
      setCopyError(
        err instanceof Error ? err.message : 'Unable to copy connected Screenshot + Draft.'
      );
    }
  };

  const handleShareBoth = async (mediaItems: TicketMediaItem[], ticketList: FormattedTicket[]) => {
    setCopyError(null);
    const sharedNatively = await shareWithMedia(mediaItems, serializeTicketsWhatsApp(ticketList));
    if (!sharedNatively) {
      await handleCopyBothCombined(mediaItems, ticketList, 'share-fallback');
    }
  };

  const handleDownloadBoth = async (mediaItems: TicketMediaItem[], ticketList: FormattedTicket[]) => {
    setCopyError(null);
    try {
      await downloadConnectedTicketPng(mediaItems, ticketList);
    } catch (err: unknown) {
      setCopyError(
        err instanceof Error ? err.message : 'Unable to download connected Screenshot + Draft.'
      );
    }
  };

  const issueCount = tickets.filter((t) => t.type === 'Issue / Defect').length;
  const reqCount = tickets.filter((t) => t.type === 'New Requirement').length;

  return (
    <section
      className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden"
      aria-label="Standardized ticket output"
    >
      {/* Pane Toolbar */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => onTabChange('markdown')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'markdown'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Output Preview
          </button>
          <button
            type="button"
            onClick={() => onTabChange('structured')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'structured'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Structured Fields
          </button>
          <button
            type="button"
            onClick={() => onTabChange('table')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'table'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Batch Table
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {tickets.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => handleCopy(fullWhatsApp, 'all-whatsapp')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === 'all-whatsapp' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied Text</span>
                  </>
                ) : (
                  <>
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Copy WhatsApp</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleCopy(fullMarkdown, 'all-markdown')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === 'all-markdown' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Markdown</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => exportTicketsToCsv(tickets)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>

              {onRefresh && canRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isLoading}
                  title="Re-format from current input"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Re-format</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClearAll}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline Metadata Summary Bar */}
      {tickets.length > 0 && (
        <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-4 text-xs text-slate-600 flex-wrap">
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span className="font-medium text-slate-900">{tickets.length} formatted</span>
            <span aria-hidden="true">·</span>
            <span className="text-red-700">{issueCount} Issue / Defect</span>
            <span aria-hidden="true">·</span>
            <span className="text-teal-700">{reqCount} New Requirement</span>
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setCopyFormat('whatsapp')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                copyFormat === 'whatsapp'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              WhatsApp (*bold*)
            </button>
            <button
              type="button"
              onClick={() => setCopyFormat('markdown')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                copyFormat === 'markdown'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Markdown (**bold**)
            </button>
          </div>
        </div>
      )}

      {statusNotice && (
        <div className="mx-5 mt-4 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs text-teal-800">
          {statusNotice}
        </div>
      )}

      {copyError && (
        <div className="mx-5 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
          {copyError}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 flex flex-col min-h-[420px]">
        {isLoading ? (
          <div className="p-5 flex flex-col gap-4" aria-busy="true">
            <div className="h-5 w-40 bg-slate-100 rounded animate-pulse" />
            <div className="space-y-2.5">
              <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-1/2 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-5/6 bg-slate-100 rounded animate-pulse" />
              <div className="h-16 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-2/3 bg-slate-100 rounded animate-pulse" />
            </div>
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-5 flex-1 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <p className="text-xs font-semibold text-slate-900">Standard Output Format</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Paste any random QA notes, URLs, or screenshots on the left and click Format Tickets to convert into this format.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setCopyFormat('whatsapp')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      copyFormat === 'whatsapp'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopyFormat('markdown')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      copyFormat === 'markdown'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Markdown
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopy(activePreviewText, 'basic-template')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedId === 'basic-template' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Format</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <pre className="flex-1 w-full rounded-lg border border-slate-200 bg-slate-950 text-slate-100 p-4 text-xs sm:text-[13px] font-mono leading-relaxed whitespace-pre-wrap break-words overflow-x-auto select-all">
              {activePreviewText}
            </pre>
          </div>
        ) : activeTab === 'markdown' ? (
          <div className="p-5 flex-1 flex flex-col">
            {/* Unified Connected Draft Card (Screenshot + Formatted Ticket connected together) */}
            <div className="flex-1 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
              {uniqueAttachedMedia.length > 0 && (
                <>
                  {/* Connected Action Header */}
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        Connected Screenshot &amp; Draft
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Copy or share screenshot and ticket draft together in one paste
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {hasAttachedImages && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyBothCombined(uniqueAttachedMedia, tickets, 'copy-both')
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {copiedId === 'copy-both' || copiedId === 'share-fallback' ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Copied Both</span>
                              </>
                            ) : (
                              <>
                                <ImageIcon className="w-3.5 h-3.5" />
                                <span>Copy Both (Image + Draft)</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleShareBoth(uniqueAttachedMedia, tickets)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Share Both</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadBoth(uniqueAttachedMedia, tickets)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Save Both</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Connected Screenshot Strip */}
                  <div className="p-4 bg-slate-50/40 border-b border-slate-200 flex flex-col gap-3">
                    {uniqueAttachedMedia.map((item) => {
                      const isVideo = item.mimeType.startsWith('video/');
                      const imgKey = `img-${item.id}`;
                      return (
                        <div key={item.id} className="flex flex-col gap-2">
                          {isVideo ? (
                            <div className="rounded-lg bg-slate-900 text-white p-4 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Video className="w-5 h-5 shrink-0" />
                                <span className="text-xs font-medium truncate">{item.name}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => downloadMediaItem(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white/10 hover:bg-white/20 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Save Video</span>
                              </button>
                            </div>
                          ) : (
                            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                              <img
                                src={item.dataUrl}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                className="w-full max-h-64 object-contain bg-slate-100"
                              />
                              <div className="px-3 py-2 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap bg-white">
                                <span className="text-xs text-slate-600 truncate">{item.name}</span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyScreenshot(item, imgKey)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {copiedId === imgKey ? (
                                      <>
                                        <Check className="w-3 h-3 text-teal-700" />
                                        <span>Screenshot Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <ImageIcon className="w-3 h-3" />
                                        <span>Copy Screenshot Only</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => downloadMediaItem(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>Save</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Connected Formatted Draft Body */}
              <pre className="flex-1 w-full bg-slate-950 text-slate-100 p-4 text-xs sm:text-[13px] font-mono leading-relaxed whitespace-pre-wrap break-words overflow-x-auto select-all">
                {activePreviewText}
              </pre>
            </div>
          </div>
        ) : activeTab === 'structured' ? (
          <div className="divide-y divide-slate-200">
            {tickets.map((ticket) => {
              const isDefect = ticket.type === 'Issue / Defect';
              const ticketHasImg = Boolean(
                ticket.media && ticket.media.some((m) => !m.mimeType.startsWith('video/'))
              );
              return (
                <div key={ticket.id} className="p-5 flex flex-col gap-3.5">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        Sr. No. {ticket.srNo}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          isDefect ? 'text-red-700' : 'text-teal-700'
                        }`}
                      >
                        {isDefect ? (
                          <AlertCircle className="w-3.5 h-3.5" />
                        ) : (
                          <PlusCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{ticket.type}</span>
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-medium text-slate-700">{ticket.module}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {ticketHasImg && ticket.media && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyBothCombined(
                              ticket.media!,
                              [ticket],
                              `struct-both-${ticket.id}`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {copiedId === `struct-both-${ticket.id}` ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Copied Both</span>
                            </>
                          ) : (
                            <>
                              <ImageIcon className="w-3 h-3" />
                              <span>Copy Both</span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(serializeSingleTicketWhatsApp(ticket), `wa-${ticket.id}`)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {copiedId === `wa-${ticket.id}` ? (
                          <>
                            <Check className="w-3 h-3 text-teal-700" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <MessageSquare className="w-3 h-3" />
                            <span>Copy WhatsApp</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(serializeSingleTicketMarkdown(ticket), ticket.id)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {copiedId === ticket.id ? (
                          <>
                            <Check className="w-3 h-3 text-teal-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy Markdown</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveTicket(ticket.id)}
                        aria-label={`Remove ticket ${ticket.srNo}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {ticket.media && ticket.media.length > 0 && (
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {ticket.media.map((item) =>
                        item.mimeType.startsWith('video/') ? (
                          <div
                            key={item.id}
                            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-700"
                          >
                            <Video className="w-3.5 h-3.5" />
                            <span className="truncate max-w-[180px]">{item.name}</span>
                          </div>
                        ) : (
                          <img
                            key={item.id}
                            src={item.dataUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="h-16 w-24 rounded-md object-cover border border-slate-200 bg-slate-100"
                          />
                        )
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Sr. No.
                      </label>
                      <input
                        type="text"
                        value={ticket.srNo}
                        onChange={(e) => onUpdateTicket(ticket.id, { srNo: e.target.value })}
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Type
                      </label>
                      <select
                        value={ticket.type}
                        onChange={(e) =>
                          onUpdateTicket(ticket.id, { type: e.target.value as TicketType })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="Issue / Defect">Issue / Defect</option>
                        <option value="New Requirement">New Requirement</option>
                      </select>
                    </div>

                    <div className="md:col-span-6">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Module
                      </label>
                      <input
                        type="text"
                        value={ticket.module}
                        onChange={(e) => onUpdateTicket(ticket.id, { module: e.target.value })}
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-12">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        URL
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={ticket.url}
                          onChange={(e) => onUpdateTicket(ticket.id, { url: e.target.value })}
                          className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-slate-800 focus:border-blue-600 focus:outline-none"
                        />
                        {ticket.url.startsWith('http') && (
                          <a
                            href={ticket.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-slate-500 hover:text-blue-600 border border-slate-200 rounded-md shrink-0"
                            title="Open URL"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-12">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Description
                      </label>
                      <textarea
                        rows={2}
                        value={ticket.description}
                        onChange={(e) =>
                          onUpdateTicket(ticket.id, { description: e.target.value })
                        }
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-slate-900 focus:border-blue-600 focus:outline-none leading-relaxed"
                      />
                    </div>

                    <div className="md:col-span-12">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Screenshot / Video (if applicable)
                      </label>
                      <input
                        type="text"
                        value={ticket.screenshotVideo}
                        onChange={(e) =>
                          onUpdateTicket(ticket.id, { screenshotVideo: e.target.value })
                        }
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-slate-700 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col flex-1">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by module, URL, or description..."
                  className="w-full rounded-md border border-slate-200 pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['ALL', 'Issue / Defect', 'New Requirement'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setTypeFilter(status)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      typeFilter === status
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {status === 'ALL' ? 'All' : status}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-4 whitespace-nowrap">Sr.</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Type</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Module</th>
                    <th className="py-2.5 px-4">Description</th>
                    <th className="py-2.5 px-4 whitespace-nowrap text-right">Copy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredTickets.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                        No tickets match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTickets.map((ticket) => {
                      const isDefect = ticket.type === 'Issue / Defect';
                      return (
                        <tr key={ticket.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-900 align-top">
                            {ticket.srNo}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap align-top">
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
                              <span>{ticket.type}</span>
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-800 align-top max-w-[180px]">
                            <div className="truncate" title={ticket.module}>
                              {ticket.module}
                            </div>
                            {ticket.url !== 'N/A' && (
                              <div className="text-[11px] font-mono text-slate-400 truncate">
                                {ticket.url}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 align-top max-w-md leading-relaxed">
                            {ticket.description}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap align-top">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(serializeSingleTicketWhatsApp(ticket), `tbl-wa-${ticket.id}`)
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded transition-colors cursor-pointer"
                              >
                                {copiedId === `tbl-wa-${ticket.id}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-teal-700" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <MessageSquare className="w-3 h-3" />
                                    <span>WhatsApp</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(serializeSingleTicketMarkdown(ticket), `tbl-${ticket.id}`)
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                              >
                                {copiedId === `tbl-${ticket.id}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-teal-600" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>MD</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
