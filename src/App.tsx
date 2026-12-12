import { Suspense, lazy, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { TicketComposer } from './components/TicketComposer';
import { TicketOutputPane, type OutputTab } from './components/TicketOutputPane';
import { HistoryPanel } from './components/HistoryPanel';
import type {
  FormatTicketsResponse,
  FormattedTicket,
  HistoryEntry,
  MediaAttachment,
  TicketMediaItem,
} from './types/ticket';
import { exportTicketsToCsv } from './utils/formatters';
import {
  loadAllMediaBatches,
  pruneMediaBatches,
  saveMediaBatch,
} from './utils/mediaStore';

const RulesReference = lazy(() =>
  import('./components/RulesReference').then((m) => ({ default: m.RulesReference }))
);

type AppView = 'formatter' | 'log' | 'history' | 'specification';

const STORAGE_KEY = 'ticketspec_saved_tickets_v1';
const HISTORY_STORAGE_KEY = 'ticketspec_history_v1';
const SR_NO_STORAGE_KEY = 'ticketspec_next_sr_no_v1';
const MAX_HISTORY_ENTRIES = 10; // Guarantees at least 5+ entries retained

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('formatter');
  const [outputTab, setOutputTab] = useState<OutputTab>('markdown');
  const [rawInput, setRawInput] = useState('');
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);
  const [startingSrNo, setStartingSrNo] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(SR_NO_STORAGE_KEY);
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (Number.isFinite(parsed) && parsed >= 1) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return 1;
  });
  const [appendMode, setAppendMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tickets, setTickets] = useState<FormattedTicket[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as FormattedTicket[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore corrupt localStorage entries
    }
    return [];
  });

  const [history, setHistory] = useState<HistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as HistoryEntry[];
        if (Array.isArray(parsed)) return parsed.slice(0, MAX_HISTORY_ENTRIES);
      }
    } catch {
      // Ignore corrupt localStorage entries
    }
    return [];
  });

  // Hydrate screenshots asynchronously from IndexedDB after first paint
  useEffect(() => {
    let active = true;
    loadAllMediaBatches().then((mediaMap) => {
      if (!active || Object.keys(mediaMap).length === 0) return;
      setTickets((prev) =>
        prev.map((t) =>
          !t.media?.length && mediaMap[t.id] ? { ...t, media: mediaMap[t.id] } : t
        )
      );
      setHistory((prev) =>
        prev.map((entry) => ({
          ...entry,
          tickets: entry.tickets.map((t) =>
            !t.media?.length && mediaMap[t.id] ? { ...t, media: mediaMap[t.id] } : t
          ),
        }))
      );
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist lightweight text-only tickets in localStorage for instant startup
  useEffect(() => {
    try {
      const textOnly = tickets.map(({ media: _media, ...rest }) => rest);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(textOnly));
    } catch {
      // Ignore storage quota errors
    }
  }, [tickets]);

  // Persist lightweight text-only history in localStorage
  useEffect(() => {
    try {
      const textOnlyHistory = history.map((entry) => ({
        ...entry,
        tickets: entry.tickets.map(({ media: _media, ...rest }) => rest),
      }));
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(textOnlyHistory));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  // Debounce IndexedDB cleanup so typing in Structured Fields stays instant
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const activeIds = new Set<string>();
      tickets.forEach((t) => activeIds.add(t.id));
      history.forEach((entry) => entry.tickets.forEach((t) => activeIds.add(t.id)));
      pruneMediaBatches(activeIds);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [history, tickets]);

  useEffect(() => {
    try {
      localStorage.setItem(SR_NO_STORAGE_KEY, String(startingSrNo));
    } catch {
      // Ignore storage quota errors
    }
  }, [startingSrNo]);

  const handleAddAttachments = (items: MediaAttachment[]) => {
    setAttachments((prev) => [...prev, ...items]);
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  };

  const handleClearComposer = () => {
    attachments.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    setRawInput('');
    setAttachments([]);
    setError(null);
  };

  const handleFormat = async () => {
    if (!rawInput.trim() && attachments.length === 0) {
      setError('Enter raw notes, a URL, or attach a screenshot before formatting.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const requestBody = JSON.stringify({
        rawInput,
        startingSrNo,
        attachments: attachments.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          data: a.data,
        })),
      });

      const sendRequest = async () => {
        const response = await fetch('/api/format-tickets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: requestBody,
        });
        const rawText = await response.text();
        return { response, rawText };
      };

      let { response, rawText } = await sendRequest();

      // If container/proxy returned an HTML wake-up or SPA fallback page, retry once briefly
      if (rawText.trimStart().startsWith('<')) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        ({ response, rawText } = await sendRequest());
      }

      if (rawText.trimStart().startsWith('<')) {
        if (response.status === 413) {
          throw new Error(
            'Attached screenshots or video exceed the server request limit. Please use smaller or fewer files.'
          );
        }
        throw new Error(
          `Formatting API returned HTML (status ${response.status}) instead of JSON. Please wait a few seconds and click Retry.`
        );
      }

      let payload: FormatTicketsResponse & { error?: string };
      try {
        payload = JSON.parse(rawText) as FormatTicketsResponse & { error?: string };
      } catch {
        throw new Error(`Unexpected response from server (status ${response.status}). Please click Retry.`);
      }

      if (!response.ok) {
        throw new Error(payload.error || `Request failed with status ${response.status}`);
      }

      const ticketMedia: TicketMediaItem[] = attachments.map((a) => ({
        id: a.id,
        name: a.name,
        mimeType: a.mimeType,
        dataUrl: `data:${a.mimeType};base64,${a.data}`,
      }));

      const now = new Date().toISOString();
      const newTickets: FormattedTicket[] = payload.tickets.map((t, index) => ({
        id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        srNo: t.srNo,
        type: t.type,
        module: t.module,
        url: t.url,
        description: t.description,
        screenshotVideo: t.screenshotVideo,
        createdAt: now,
        attachmentNames: attachments.map((a) => a.name),
        media: ticketMedia,
      }));

      if (ticketMedia.length > 0) {
        newTickets.forEach((t) => {
          void saveMediaBatch(t.id, ticketMedia);
        });
      }

      const historyEntry: HistoryEntry = {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: now,
        rawInput,
        tickets: newTickets,
      };

      const highestSrNo = newTickets.reduce((max, t) => {
        const parsed = parseInt(t.srNo, 10);
        return Number.isFinite(parsed) && parsed > max ? parsed : max;
      }, 0);
      const nextSrNo = Math.max(startingSrNo + newTickets.length, highestSrNo + 1);

      setTickets((prev) => (appendMode ? [...prev, ...newTickets] : newTickets));
      setHistory((prev) => [historyEntry, ...prev].slice(0, MAX_HISTORY_ENTRIES));
      setStartingSrNo(nextSrNo);
      if (activeView === 'specification') {
        setActiveView('formatter');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to format tickets.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateTicket = (id: string, patch: Partial<FormattedTicket>) => {
    setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const handleRemoveTicket = (id: string) => {
    setTickets((prev) => prev.filter((t) => t.id !== id));
  };

  const handleClearAllTickets = () => {
    setTickets([]);
  };

  const handleRefreshWorkspace = () => {
    attachments.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    setRawInput('');
    setAttachments([]);
    setError(null);
    setTickets([]);
    setOutputTab('markdown');
  };

  const handleRestoreHistory = (entry: HistoryEntry) => {
    setRawInput(entry.rawInput);
    setTickets(entry.tickets);
    setError(null);
    setOutputTab('markdown');
    setActiveView('formatter');
  };

  const handleRemoveHistoryEntry = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearHistory = () => {
    setHistory([]);
  };

  const handleNavClick = (view: AppView) => {
    setActiveView(view);
    if (view === 'log') {
      setOutputTab('table');
    } else if (view === 'formatter' && outputTab === 'table') {
      setOutputTab('markdown');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Three-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-8">
          <a
            href="#formatter"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('formatter');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            TicketSpec
          </a>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => handleNavClick('formatter')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                activeView === 'formatter'
                  ? 'text-slate-900 border-b-2 border-blue-600'
                  : 'hover:text-slate-900'
              }`}
            >
              Formatter
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('log')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                activeView === 'log'
                  ? 'text-slate-900 border-b-2 border-blue-600'
                  : 'hover:text-slate-900'
              }`}
            >
              Batch Log
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('history')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                activeView === 'history'
                  ? 'text-slate-900 border-b-2 border-blue-600'
                  : 'hover:text-slate-900'
              }`}
            >
              History
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('specification')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                activeView === 'specification'
                  ? 'text-slate-900 border-b-2 border-blue-600'
                  : 'hover:text-slate-900'
              }`}
            >
              Specification
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => exportTicketsToCsv(tickets)}
              disabled={tickets.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {activeView === 'specification' ? (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
                Loading specification...
              </div>
            }
          >
            <RulesReference />
          </Suspense>
        ) : activeView === 'history' ? (
          <div className="flex flex-col gap-5">
            <div className="flex items-end justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                  Formatting History
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Restore any recent QA ticket run, copy WhatsApp drafts, or copy combined screenshot cards.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleNavClick('formatter')}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Back to Formatter
              </button>
            </div>
            <HistoryPanel
              entries={history}
              onRestore={handleRestoreHistory}
              onRemoveEntry={handleRemoveHistoryEntry}
              onClearHistory={handleClearHistory}
            />
          </div>
        ) : activeView === 'log' ? (
          <div className="flex flex-col gap-5">
            <div className="flex items-end justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                  QA &amp; ERP Batch Log
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Search, filter, refine, and export all standardized tickets in your current session.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleNavClick('formatter')}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Back to Formatter
              </button>
            </div>
            <TicketOutputPane
              tickets={tickets}
              activeTab="table"
              onTabChange={(tab) => {
                setOutputTab(tab);
                if (tab !== 'table') setActiveView('formatter');
              }}
              isLoading={isSubmitting}
              onUpdateTicket={handleUpdateTicket}
              onRemoveTicket={handleRemoveTicket}
              onClearAll={handleClearAllTickets}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex items-end justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                  Automated QA &amp; ERP Ticket Formatter
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Convert unstructured bug notes, ERP URLs, and live screenshots into strict developer-ready ticket blocks.
                </p>
              </div>

              <button
                type="button"
                onClick={handleRefreshWorkspace}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-5 flex flex-col">
                <TicketComposer
                  rawInput={rawInput}
                  onRawInputChange={setRawInput}
                  attachments={attachments}
                  onAddAttachments={handleAddAttachments}
                  onRemoveAttachment={handleRemoveAttachment}
                  startingSrNo={startingSrNo}
                  onStartingSrNoChange={setStartingSrNo}
                  appendMode={appendMode}
                  onAppendModeChange={setAppendMode}
                  isSubmitting={isSubmitting}
                  error={error}
                  onSubmit={handleFormat}
                  onClearComposer={handleClearComposer}
                />
              </div>

              <div className="lg:col-span-7 flex flex-col">
                <TicketOutputPane
                  tickets={tickets}
                  activeTab={outputTab}
                  onTabChange={setOutputTab}
                  isLoading={isSubmitting}
                  onUpdateTicket={handleUpdateTicket}
                  onRemoveTicket={handleRemoveTicket}
                  onClearAll={handleClearAllTickets}
                  onRefresh={handleFormat}
                  canRefresh={rawInput.trim().length > 0 || attachments.length > 0}
                />
              </div>
            </div>

            <HistoryPanel
              entries={history}
              onRestore={handleRestoreHistory}
              onRemoveEntry={handleRemoveHistoryEntry}
              onClearHistory={handleClearHistory}
            />
          </div>
        )}
      </main>
    </div>
  );
}
