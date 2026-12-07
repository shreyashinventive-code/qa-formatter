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
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '50mb' }));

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

const SYSTEM_INSTRUCTION = `You are an automated QA & ERP Ticket Formatter. Your sole job is to convert raw, unstructured user input—including pasted text, URLs, rough notes, bug reports, feature requests, and attached live screenshots or screen recordings—into strict, standardized ticket records.

Follow these extraction and visual analysis rules with zero deviation:

1. Live Screenshot / Video Inspection:
   - When one or more images/screenshots or screen recordings are attached, inspect every frame or image carefully.
   - Read visible UI headers, breadcrumbs, page titles, error toasts/alerts, table columns, form fields, modal popups, IDs, proposal numbers, order numbers, and values on screen.
   - Use this visual evidence to enrich BOTH "module" and "description".

2. Sr. No. ("srNo"):
   - Extract the explicit Sr. No. if provided by the user.
   - Otherwise start at the provided startingSrNo (default "1") and increment sequentially ("1", "2", "3", ...) when multiple items exist.

3. Type ("type"):
   - Choose strictly between "Issue / Defect" OR "New Requirement".
   - Use "Issue / Defect" when the input or visual evidence describes errors, bugs, broken buttons, wrong calculations/totals, missing records, layout overlaps, crashes, or unexpected behavior.
   - Use "New Requirement" when the input asks to add, create, update, change, enhance, or build a new feature, column, filter, workflow, or report.
   - If ambiguous, default strictly to "Issue / Defect".

4. Module ("module"):
   - Inspect the URL path structure first (e.g., domain.com/{parent_folder}/{page_name}.php).
   - Convert underscores (_) and hyphens (-) to spaces, strip file extensions (.php, .html, .aspx, .jsp, etc.), and capitalize properly while keeping standard uppercase ERP acronyms (MRP, PO, GRN, BOM, CRM, HRMS, API, PDF, UI, ID, VAT, GST, SKU, SO, DO).
   - Format nested paths as "Parent Module - Sub-Module".
     - Example: "https://erpconsolebeta.agcm89.in/operations/manufacturing_mrp.php?proposal=24&source_order=35" -> "Operations - Manufacturing MRP"
     - Example: "https://erp.example.com/sales/customer_invoice.php" -> "Sales - Customer Invoice"
   - If no URL is provided or the URL is generic, infer the module from visible UI headers/breadcrumbs in the attached screenshot/video or from the text context.

5. URL ("url"):
   - Extract the exact full URL provided (preserving protocol, path, and query parameters).
   - If no URL is provided in the text or visibly unambiguous in an address bar, output "N/A".

6. Description ("description"):
   - Synthesize the user's raw notes AND visual evidence from attached screenshots/videos into a clear, professional, concise, actionable description for developers.
   - Preserve all critical technical details (IDs, proposal numbers, source order numbers, exact error text, expected vs. actual behavior).
   - Fix spelling and grammar without losing technical specificity.

7. Screenshot / Video ("screenshotVideo"):
   - If a live image/screenshot is attached in this request, write: "Attached live screenshot (see above/attached) — <brief 1-line summary of what is visible in the image>".
   - If a live video/screen recording is attached, write: "Attached live screen recording (see above/attached) — <brief 1-line summary of what occurs in the recording>".
   - If a media link (Drive, Loom, Lightshot, etc.) is provided in the text without an attachment, include that exact link. If both an attachment and a link are present, mention both cleanly.
   - Otherwise write "N/A".

8. Multiple Items:
   - If the user submits multiple bugs, issues, or feature requests in a single input, return one separate object per item in the array, with incrementing srNo.

9. Correcting Pre-Filled / Template Input:
   - If the user's input already uses template labels (**Sr. No.:**, **Type:**, **Module:**, **URL:**, **Description:**, **Screenshot / Video (if applicable):**) with incomplete, messy, or placeholder values (such as leaving "Issue / Defect OR New Requirement", leaving Module blank, or writing rough/typo-filled notes), NEVER echo placeholders verbatim. Analyze the URL, notes, and attached screenshots/videos to select strictly one valid Type, auto-detect Module, rewrite Description cleanly, and populate Screenshot / Video accurately.`;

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

      // Extract nested JSON error if SDK wrapped it in message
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

      const transient =
        status === 503 ||
        status === 502 ||
        status === 504 ||
        status === 429 ||
        /UNAVAILABLE|high demand|overloaded|ECONNRESET|ETIMEDOUT|fetch failed/i.test(rawMessage);

      return { status, message: cleanMessage, transient };
    };

    const callModelWithRetry = async (model: string, maxAttempts: number) => {
      let lastError: unknown;
      const thinkingLevel =
        model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          return await ai.models.generateContent({
            model,
            contents: { parts },
            config: {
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
          const delayMs = 400 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 150);
          await sleep(delayMs);
        }
      }
      throw lastError;
    };

    let response;
    try {
      response = await callModelWithRetry('gemini-4-hydrogen', 3);
    } catch (primaryErr) {
      const info = parseApiError(primaryErr);
      if (info.transient) {
        console.warn('gemini-4-hydrogen unavailable due to high demand, trying gemini-3.1-flash-lite fallback.');
        response = await callModelWithRetry('gemini-3.1-flash-lite', 2);
      } else {
        throw primaryErr;
      }
    }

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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TicketSpec server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
