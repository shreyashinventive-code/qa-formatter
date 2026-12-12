import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2, Upload, Video } from 'lucide-react';
import type { MediaAttachment } from '../types/ticket';
import { formatBytes, readFileAsAttachment, SAMPLE_PRESETS } from '../utils/formatters';

interface TicketComposerProps {
  rawInput: string;
  onRawInputChange: (val: string) => void;
  attachments: MediaAttachment[];
  onAddAttachments: (items: MediaAttachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  startingSrNo: number;
  onStartingSrNoChange: (val: number) => void;
  appendMode: boolean;
  onAppendModeChange: (val: boolean) => void;
  isSubmitting: boolean;
  error: string | null;
  onSubmit: () => void;
  onClearComposer: () => void;
}

export const TicketComposer: React.FC<TicketComposerProps> = ({
  rawInput,
  onRawInputChange,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  startingSrNo,
  onStartingSrNoChange,
  appendMode,
  onAppendModeChange,
  isSubmitting,
  error,
  onSubmit,
  onClearComposer,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | File[]) => {
    setMediaError(null);
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );

    if (files.length === 0) {
      setMediaError('Only image screenshots (.png, .jpg, .webp) and screen recordings (.mp4, .webm) are supported.');
      return;
    }

    try {
      const processed = await Promise.all(files.map(readFileAsAttachment));
      onAddAttachments(processed);
    } catch (err: unknown) {
      setMediaError(err instanceof Error ? err.message : 'Unable to attach file.');
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    const mediaFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && (item.type.startsWith('image/') || item.type.startsWith('video/'))) {
        const file = item.getAsFile();
        if (file) mediaFiles.push(file);
      }
    }

    if (mediaFiles.length > 0) {
      e.preventDefault();
      await handleFiles(mediaFiles);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleFiles(e.dataTransfer.files);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!isSubmitting) onSubmit();
    }
  };

  return (
    <section
      onPaste={handlePaste}
      className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden"
      aria-label="Raw QA and ERP ticket input"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Raw Input &amp; Media</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Paste rough notes, ERP URLs, or screenshots directly with Ctrl+V
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onRawInputChange(preset.text)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 flex flex-col gap-4 flex-1">
        <div className="flex flex-col gap-1.5 flex-1">
          <div className="flex items-center justify-between">
            <label htmlFor="raw-qa-notes" className="text-xs font-medium text-slate-700">
              Notes, URLs, or numbered bug list
            </label>
            {(rawInput.trim().length > 0 || attachments.length > 0) && (
              <button
                type="button"
                onClick={onClearComposer}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear input
              </button>
            )}
          </div>
          <textarea
            id="raw-qa-notes"
            value={rawInput}
            onChange={(e) => onRawInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={9}
            placeholder="Paste an ERP URL, rough QA notes, error messages, or multiple numbered items...&#10;&#10;Example:&#10;https://erpconsolebeta.agcm89.in/operations/manufacturing_mrp.php?proposal=24&source_order=35&#10;Total qty not updating when changing BOM revision."
            className="w-full min-h-[210px] resize-y rounded-lg border border-slate-200 bg-slate-50/50 px-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors font-sans leading-relaxed"
          />
        </div>

        {/* Drag-and-drop & click upload zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed p-4 transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/60'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/mp4,video/webm,video/quicktime"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />

          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-slate-600">
                <ImagePlus className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-800">
                  Attach live screenshots or screen recordings
                </p>
                <p className="text-xs text-slate-500">
                  Drag &amp; drop files, paste with Ctrl+V, or browse PNG, JPG, WEBP, MP4, WEBM
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Media</span>
            </button>
          </div>

          {attachments.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {attachments.map((att) => {
                const isVideo = att.mimeType.startsWith('video/');
                return (
                  <div
                    key={att.id}
                    className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-lg p-2"
                  >
                    {isVideo ? (
                      <div className="w-12 h-10 rounded bg-slate-900 text-white flex items-center justify-center shrink-0">
                        <Video className="w-4 h-4" />
                      </div>
                    ) : (
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-10 rounded object-cover border border-slate-200 shrink-0 bg-slate-100"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-800 truncate">{att.name}</p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatBytes(att.size)} · {isVideo ? 'Video' : 'Screenshot'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(att.id)}
                      aria-label={`Remove ${att.name}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {(mediaError || error) && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-center justify-between gap-3"
          >
            <span>{mediaError || error}</span>
            {error && !mediaError && (
              <button
                type="button"
                onClick={onSubmit}
                disabled={isSubmitting}
                className="px-2.5 py-1 text-xs font-medium text-red-800 bg-white border border-red-200 hover:bg-red-100 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Bottom formatting controls */}
        <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <label htmlFor="starting-sr-no" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                Next Sr. No.
              </label>
              <input
                id="starting-sr-no"
                type="number"
                min={1}
                value={startingSrNo}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  onStartingSrNoChange(Number.isFinite(val) && val >= 1 ? val : 1);
                }}
                className="w-16 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              {startingSrNo > 1 && (
                <button
                  type="button"
                  onClick={() => onStartingSrNoChange(1)}
                  title="Reset Sr. No. counter back to 1"
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onAppendModeChange(false)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !appendMode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Replace Output
              </button>
              <button
                type="button"
                onClick={() => onAppendModeChange(true)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  appendMode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Append to Log
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onSubmit}
            disabled={isSubmitting || (!rawInput.trim() && attachments.length === 0)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Formatting...</span>
              </>
            ) : (
              <span>Format Tickets</span>
            )}
          </button>
        </div>
      </div>
    </section>
  );
};
