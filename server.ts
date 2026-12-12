import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

let cachedAi: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

function getAiClient(apiKey: string): GoogleGenAI {
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedAi;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx >= 0 ? Number(process.argv[portArgIdx + 1]) : NaN;
const PORT = (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT)) || 3000;

app.use(express.json({ limit: '50mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

interface AttachmentPayload {
  name: string;
  mimeType: string;
  data: string;
}

interface TicketResult {
  srNo: string;
  type: 'Issue / Defect' | 'New Requirement';
  module: string;
  url: string;
  description: string;
  screenshotVideo: string;
}

const SYSTEM_INSTRUCTION = `You are an automated QA & ERP Ticket Formatter. Convert raw unstructured input (text, URLs, notes, bug reports, feature requests, and attached screenshots/videos) into strict standardized ticket records.

Rules:
1. Visual Inspection: When screenshots/videos are attached, inspect all visible UI headers, breadcrumbs, page titles, error alerts, table columns, fields, modals, IDs, proposal/order numbers, and values to enrich "module" and "description".
2. Sr. No. ("srNo"): Extract explicit Sr. No. if provided; otherwise start at startingSrNo (default "1") and increment sequentially ("1", "2", "3", ...).
3. Type ("type"): Strictly "Issue / Defect" OR "New Requirement". Use "Issue / Defect" for bugs, errors, broken buttons, wrong totals, missing elements, overlaps, crashes, or unexpected behavior (default if ambiguous). Use "New Requirement" for requests to add, create, enhance, or build new features/columns/filters/reports.
4. Module ("module"): Derive from URL path first (domain/{parent}/{page}.php) -> strip extension, replace _/- with spaces, Title Case while keeping ERP acronyms uppercase (MRP, PO, GRN, BOM, CRM, HRMS, API, PDF, UI, ID, VAT, GST, SKU, SO, DO). Format nested paths as "Parent Module - Sub-Module" (e.g. ".../operations/manufacturing_mrp.php?..." -> "Operations - Manufacturing MRP"). Without a specific URL, infer from visible UI headers/breadcrumbs or text.
5. URL ("url"): Exact full URL including query parameters, or "N/A".
6. Description ("description"): Clear, concise, developer-ready synthesis of notes and visual evidence. Preserve IDs, proposal/order numbers, exact errors, and expected vs. actual behavior; fix grammar/typos.
7. Screenshot / Video ("screenshotVideo"): For attached image -> "Attached live screenshot (see above/attached) — <1-line visual summary>". For attached video -> "Attached live screen recording (see above/attached) — <1-line summary>". For media links in text, include exact link. Otherwise "N/A".
8. Multiple Items: Return one object per distinct bug/request with incrementing srNo.
9. Incomplete Templates: Never echo template placeholders ("Issue / Defect OR New Requirement", blank Module); infer and complete every field.`;

function formatTicketMarkdown(tickets: TicketResult[]): string {
  return tickets
    .map(
      (t) =>
        `**Sr. No.:** ${t.srNo}\n` +
        `**Type:** ${t.type}\n` +
        `**Module:** ${t.module}\n` +
        `**URL:** ${t.url}\n` +
        `**Description:** ${t.description}\n` +
        `**Screenshot / Video (if applicable):** ${t.screenshotVideo}`
    )
    .join('\n\n---\n\n');
}

app.post('/api/format-tickets', async (req, res) => {
  const startedAt = Date.now();
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      rawInput?: string;
      startingSrNo?: number;
      attachments?: AttachmentPayload[];
    };

    const rawInput = typeof body.rawInput === 'string' ? body.rawInput.trim() : '';
    const startingSrNo =
      typeof body.startingSrNo === 'number' && Number.isFinite(body.startingSrNo) && body.startingSrNo >= 1
        ? Math.floor(body.startingSrNo)
        : 1;
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];

    if (!rawInput && attachments.length === 0) {
      res.status(400).json({
        error: 'Provide raw QA notes, a URL, or at least one screenshot/screen recording.',
      });
      return;
    }

    const ai = getAiClient(apiKey);

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    for (const att of attachments) {
      if (att && typeof att.data === 'string' && typeof att.mimeType === 'string' && att.data.length > 0) {
        parts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.data,
          },
        });
      }
    }

    const attachmentMeta =
      attachments.length > 0
        ? `Attached media count: ${attachments.length} (${attachments
            .map((a) => `${a.name} [${a.mimeType}]`)
            .join(', ')}).`
        : 'Attached media count: 0.';

    const promptText = [
      `Starting Sr. No. (if not explicitly numbered in text): ${startingSrNo}`,
      attachmentMeta,
      'Raw user input:',
      rawInput || '(No text provided; extract ticket details directly from the attached screenshot/screen recording.)',
    ].join('\n\n');

    parts.push({ text: promptText });

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const parseApiError = (err: unknown): { status: number; message: string; transient: boolean } => {
      const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
      let status = 500;
      let cleanMessage = rawMessage;

      const maybeStatus = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
      if (typeof maybeStatus === 'number' && maybeStatus >= 400 && maybeStatus < 600) {
        status = maybeStatus;
      }

      const jsonStart = rawMessage.indexOf('{');
      if (jsonStart >= 0) {
        try {
          const parsedErr = JSON.parse(rawMessage.slice(jsonStart)) as {
            error?: { code?: number; message?: string; status?: string };
          };
          if (parsedErr?.error) {
            if (typeof parsedErr.error.code === 'number') status = parsedErr.error.code;
            if (parsedErr.error.message) cleanMessage = parsedErr.error.message;
          }
        } catch {
          // Keep rawMessage
        }
      }

      const isTimeout =
        (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) ||
        /timeout|aborted/i.test(rawMessage);

      const transient =
        isTimeout ||
        status === 503 ||
        status === 502 ||
        status === 504 ||
        status === 429 ||
        /UNAVAILABLE|high demand|overloaded|ECONNRESET|ETIMEDOUT|fetch failed/i.test(rawMessage);

      return { status, message: cleanMessage, transient };
    };

    const callModelWithRetry = async (
      model: string,
      maxAttempts: number,
      timeoutMs: number
    ) => {
      let lastError: unknown;
      const thinkingLevel =
        model === 'gemini-3.5-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          return await ai.models.generateContent({
            model,
            contents: { parts },
            config: {
              abortSignal: AbortSignal.timeout(timeoutMs),
              systemInstruction: SYSTEM_INSTRUCTION,
              thinkingConfig: { thinkingLevel },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    srNo: {
                      type: Type.STRING,
                      description: 'Ticket serial number.',
                    },
                    type: {
                      type: Type.STRING,
                      description: 'Strictly "Issue / Defect" or "New Requirement".',
                    },
                    module: {
                      type: Type.STRING,
                      description: 'Detected module formatted cleanly as Parent Module - Sub-Module.',
                    },
                    url: {
                      type: Type.STRING,
                      description: 'Exact full URL provided, or "N/A".',
                    },
                    description: {
                      type: Type.STRING,
                      description: 'Clear, concise, developer-ready description combining notes and visual evidence.',
                    },
                    screenshotVideo: {
                      type: Type.STRING,
                      description: 'Media attachment summary, media link, or "N/A".',
                    },
                  },
                  required: ['srNo', 'type', 'module', 'url', 'description', 'screenshotVideo'],
                },
              },
            },
          });
        } catch (err) {
          lastError = err;
          const info = parseApiError(err);
          if (!info.transient || attempt === maxAttempts) {
            throw err;
          }
          const delayMs = 200 * attempt + Math.floor(Math.random() * 100);
          await sleep(delayMs);
        }
      }
      throw lastError;
    };

    const hasMedia = attachments.length > 0;
    let usedModel = 'gemini-3.5-flash-lite';
    let response;
    try {
      response = await callModelWithRetry('gemini-3.5-flash-lite', 2, hasMedia ? 18000 : 10000);
    } catch (primaryErr) {
      const info = parseApiError(primaryErr);
      if (info.transient || info.status === 404) {
        usedModel = 'gemini-4-hydrogen';
        console.warn('gemini-3.5-flash-lite failed/timed out, falling back to gemini-4-hydrogen.');
        response = await callModelWithRetry('gemini-4-hydrogen', 2, hasMedia ? 25000 : 15000);
      } else {
        throw primaryErr;
      }
    }

    console.log(`[TicketSpec] Formatted via ${usedModel} in ${Date.now() - startedAt}ms`);
    const jsonStr = (response.text ?? '[]').trim();
    const parsed = JSON.parse(jsonStr) as Array<Record<string, unknown>>;

    if (!Array.isArray(parsed) || parsed.length === 0) {
      res.status(502).json({ error: 'The formatter returned no structured tickets. Try adding more detail.' });
      return;
    }

    const tickets: TicketResult[] = parsed.map((item, idx) => {
      const rawType = String(item.type ?? '').trim();
      const normalizedType: 'Issue / Defect' | 'New Requirement' =
        rawType === 'New Requirement' ? 'New Requirement' : 'Issue / Defect';

      return {
        srNo: String(item.srNo ?? startingSrNo + idx).trim() || String(startingSrNo + idx),
        type: normalizedType,
        module: String(item.module ?? 'General').trim() || 'General',
        url: String(item.url ?? 'N/A').trim() || 'N/A',
        description: String(item.description ?? '').trim() || 'No description extracted.',
        screenshotVideo: String(item.screenshotVideo ?? 'N/A').trim() || 'N/A',
      };
    });

    res.json({
      tickets,
      markdown: formatTicketMarkdown(tickets),
    });
  } catch (err: unknown) {
    const rawMessage = err instanceof Error ? err.message : 'Unexpected server error while formatting tickets.';
    let status = 500;
    let cleanMessage = rawMessage;

    const jsonStart = rawMessage.indexOf('{');
    if (jsonStart >= 0) {
      try {
        const parsedErr = JSON.parse(rawMessage.slice(jsonStart)) as {
          error?: { code?: number; message?: string };
        };
        if (parsedErr?.error) {
          if (typeof parsedErr.error.code === 'number') status = parsedErr.error.code;
          if (parsedErr.error.message) cleanMessage = parsedErr.error.message;
        }
      } catch {
        // Keep rawMessage
      }
    }

    if (status === 503 || /UNAVAILABLE|high demand/i.test(cleanMessage)) {
      status = 503;
      cleanMessage = 'The AI service is temporarily experiencing high demand. Please click Retry in a moment.';
    } else if (status === 403 || status === 400) {
      cleanMessage = `${cleanMessage} Please verify your Gemini API key in Settings > Secrets.`;
    }

    console.error('Format tickets error:', err);
    res.status(status).json({ error: cleanMessage });
  }
});

app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const errObj = err as { status?: number; statusCode?: number; type?: string; message?: string };
    const status = errObj?.statusCode || errObj?.status || 500;
    const message =
      errObj?.type === 'entity.too.large'
        ? 'Attached media exceeds the server upload limit. Please use smaller or fewer files.'
        : errObj?.message || 'Unexpected server error.';
    if (req.path.startsWith('/api/')) {
      res.status(status).json({ error: message });
      return;
    }
    next(err);
  }
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        maxAge: '1h',
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TicketSpec server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
