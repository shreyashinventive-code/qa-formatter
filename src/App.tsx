import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { TicketComposer } from './components/TicketComposer';
import { TicketOutputPane, type OutputTab } from './components/TicketOutputPane';
import { RulesReference } from './components/RulesReference';
import type { FormatTicketsResponse, FormattedTicket, MediaAttachment } from './types/ticket';
import { exportTicketsToCsv } from './utils/formatters';

type AppView = 'formatter' | 'log' | 'specification';

const STORAGE_KEY = 'ticketspec_saved_tickets_v1';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('formatter');
  const [outputTab, setOutputTab] = useState<OutputTab>('markdown');
  const [rawInput, setRawInput] = useState('');
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);
  const [startingSrNo, setStartingSrNo] = useState(1);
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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tickets));
    } catch {
      // If media dataUrls exceed localStorage quota, persist ticket text records without base64 blobs
      try {
        const compact = tickets.map(({ media: _media, ...rest }) => rest);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [tickets]);

  useEffect(() => {
    if (appendMode) {
      const nextNum = tickets.reduce((max, t) => {
        const parsed = parseInt(t.srNo, 10);
        return Number.isFinite(parsed) && parsed > max ? parsed : max;
      }, 0);
      setStartingSrNo(nextNum + 1);
    }
  }, [appendMode, tickets]);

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
      const response = await fetch('/api/format-tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawInput,
          startingSrNo,
          attachments: attachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            data: a.data,
          })),
        }),
      });

      const payload = (await response.json()) as FormatTicketsResponse & { error?: string };

      if (!response.ok) {
        throw new Error(payload.error || `Request failed with status ${response.status}`);
      }

      const ticketMedia = attachments.map((a) => ({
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

      setTickets((prev) => (appendMode ? [...prev, ...newTickets] : newTickets));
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
    setStartingSrNo(1);
  };

  const handleRefreshWorkspace = () => {
    attachments.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    setRawInput('');
    setAttachments([]);
    setError(null);
    setTickets([]);
    setStartingSrNo(1);
    setOutputTab('markdown');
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
          <RulesReference />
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
          <div className="flex flex-col gap-5">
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
          </div>
        )}
      </main>
    </div>
  );
}
