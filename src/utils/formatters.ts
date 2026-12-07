import type { FormattedTicket, MediaAttachment, TicketMediaItem } from '../types/ticket';

export const BASIC_FORMAT_TEMPLATE = `**Sr. No.:** 
**Type:** Issue / Defect OR New Requirement
**Module:** 
**URL:** 
**Description:** 
**Screenshot / Video (if applicable):** `;

export const BASIC_FORMAT_WHATSAPP = `*Sr. No.:* 
*Type:* Issue / Defect OR New Requirement
*Module:* 
*URL:* 
*Description:* 
*Screenshot / Video (if applicable):* `;

export function serializeTicketsMarkdown(tickets: FormattedTicket[]): string {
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

export function serializeSingleTicketMarkdown(t: FormattedTicket): string {
  return (
    `**Sr. No.:** ${t.srNo}\n` +
    `**Type:** ${t.type}\n` +
    `**Module:** ${t.module}\n` +
    `**URL:** ${t.url}\n` +
    `**Description:** ${t.description}\n` +
    `**Screenshot / Video (if applicable):** ${t.screenshotVideo}`
  );
}

export function serializeTicketsWhatsApp(tickets: FormattedTicket[]): string {
  return tickets
    .map(
      (t) =>
        `*Sr. No.:* ${t.srNo}\n` +
        `*Type:* ${t.type}\n` +
        `*Module:* ${t.module}\n` +
        `*URL:* ${t.url}\n` +
        `*Description:* ${t.description}\n` +
        `*Screenshot / Video (if applicable):* ${t.screenshotVideo}`
    )
    .join('\n\n---\n\n');
}

export function serializeSingleTicketWhatsApp(t: FormattedTicket): string {
  return (
    `*Sr. No.:* ${t.srNo}\n` +
    `*Type:* ${t.type}\n` +
    `*Module:* ${t.module}\n` +
    `*URL:* ${t.url}\n` +
    `*Description:* ${t.description}\n` +
    `*Screenshot / Video (if applicable):* ${t.screenshotVideo}`
  );
}

export async function copyImageToClipboard(dataUrl: string): Promise<void> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new Error('Image clipboard copy is not supported in this browser. Use Save instead.');
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load screenshot for copying.'));
    img.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas for clipboard image.');
  ctx.drawImage(img, 0, 0);

  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to convert screenshot to PNG.'));
    }, 'image/png');
  });

  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for combined card.'));
    img.src = dataUrl;
  });
}

function wrapTextTokens(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  firstLineOffset: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  let available = maxWidth - firstLineOffset;

  const pushWrappedToken = (token: string) => {
    let chunk = '';
    for (const ch of token) {
      const test = chunk + ch;
      if (ctx.measureText(test).width > available && chunk.length > 0) {
        lines.push(chunk);
        chunk = ch;
        available = maxWidth;
      } else {
        chunk = test;
      }
    }
    return chunk;
  };

  for (const word of words) {
    if (!word) continue;
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= available) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = '';
        available = maxWidth;
      }
      if (ctx.measureText(word).width > available) {
        current = pushWrappedToken(word);
      } else {
        current = word;
      }
    }
  }

  if (current || lines.length === 0) {
    lines.push(current);
  }
  return lines;
}

export async function renderConnectedTicketBlob(
  mediaItems: TicketMediaItem[],
  tickets: FormattedTicket[]
): Promise<Blob> {
  const imageItems = mediaItems.filter((m) => !m.mimeType.startsWith('video/'));
  const loadedImages = await Promise.all(imageItems.map((m) => loadImage(m.dataUrl)));

  const canvasWidth = 1120;
  const padX = 40;
  const padY = 36;
  const contentWidth = canvasWidth - padX * 2;
  const imageGap = 20;
  const lineHeight = 32;
  const fieldGap = 8;
  const ticketGap = 28;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Unable to initialize canvas context.');

  const boldFont = '600 21px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const regularFont = '400 21px "DM Sans", "Segoe UI", system-ui, sans-serif';

  interface DrawField {
    label: string;
    lines: string[];
    firstLineOffset: number;
    isUrl?: boolean;
  }

  interface DrawTicket {
    fields: DrawField[];
    height: number;
  }

  const preparedTickets: DrawTicket[] = tickets.map((t) => {
    const rawFields: Array<{ label: string; value: string; isUrl?: boolean }> = [
      { label: 'Sr. No.: ', value: t.srNo },
      { label: 'Type: ', value: t.type },
      { label: 'Module: ', value: t.module },
      { label: 'URL: ', value: t.url, isUrl: t.url.startsWith('http') },
      { label: 'Description: ', value: t.description },
      { label: 'Screenshot / Video (if applicable): ', value: t.screenshotVideo },
    ];

    let totalH = 0;
    const fields: DrawField[] = rawFields.map((f) => {
      mCtx.font = boldFont;
      const labelWidth = mCtx.measureText(f.label).width;
      mCtx.font = regularFont;
      const lines = wrapTextTokens(mCtx, f.value, contentWidth, labelWidth);
      totalH += lines.length * lineHeight + fieldGap;
      return {
        label: f.label,
        lines,
        firstLineOffset: labelWidth,
        isUrl: f.isUrl,
      };
    });

    return { fields, height: totalH };
  });

  const scaledImages = loadedImages.map((img) => {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const scale = Math.min(1, contentWidth / w);
    return {
      img,
      drawW: Math.round(w * scale),
      drawH: Math.round(h * scale),
    };
  });

  const imagesSectionHeight =
    scaledImages.length > 0
      ? scaledImages.reduce((sum, s) => sum + s.drawH, 0) +
        (scaledImages.length - 1) * imageGap +
        28 // divider margin
      : 0;

  const textSectionHeight =
    preparedTickets.reduce((sum, t) => sum + t.height, 0) +
    Math.max(0, preparedTickets.length - 1) * ticketGap;

  const totalHeight = padY * 2 + imagesSectionHeight + textSectionHeight;

  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize output canvas.');

  // Crisp light card surface (matching WhatsApp-friendly readability)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasWidth, totalHeight);

  let y = padY;

  if (scaledImages.length > 0) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (let i = 0; i < scaledImages.length; i++) {
      const { img, drawW, drawH } = scaledImages[i];
      const drawX = padX + Math.round((contentWidth - drawW) / 2);
      ctx.drawImage(img, drawX, y, drawW, drawH);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.strokeRect(drawX, y, drawW, drawH);
      y += drawH + (i < scaledImages.length - 1 ? imageGap : 0);
    }

    y += 16;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(canvasWidth - padX, y);
    ctx.stroke();
    y += 22;
  }

  ctx.textBaseline = 'top';
  for (let tIdx = 0; tIdx < preparedTickets.length; tIdx++) {
    const ticketBlock = preparedTickets[tIdx];
    for (const field of ticketBlock.fields) {
      ctx.font = boldFont;
      ctx.fillStyle = '#0F172A';
      ctx.fillText(field.label, padX, y);

      ctx.font = regularFont;
      ctx.fillStyle = field.isUrl ? '#0369A1' : '#1E293B';

      field.lines.forEach((line, lineIdx) => {
        const lineX = lineIdx === 0 ? padX + field.firstLineOffset : padX;
        ctx.fillText(line, lineX, y + lineIdx * lineHeight);
      });

      y += field.lines.length * lineHeight + fieldGap;
    }

    if (tIdx < preparedTickets.length - 1) {
      y += 8;
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(canvasWidth - padX, y);
      ctx.stroke();
      y += 18;
    }
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate combined PNG image.'));
    }, 'image/png');
  });
}

export async function copyConnectedTicketToClipboard(
  mediaItems: TicketMediaItem[],
  tickets: FormattedTicket[]
): Promise<void> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new Error('Clipboard image copy is not supported in this browser. Use Save Both instead.');
  }
  const pngBlob = await renderConnectedTicketBlob(mediaItems, tickets);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
}

export async function downloadConnectedTicketPng(
  mediaItems: TicketMediaItem[],
  tickets: FormattedTicket[]
): Promise<void> {
  const pngBlob = await renderConnectedTicketBlob(mediaItems, tickets);
  const url = URL.createObjectURL(pngBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `qa-ticket-connected-${new Date().toISOString().slice(0, 10)}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadMediaItem(item: TicketMediaItem): void {
  const link = document.createElement('a');
  link.href = item.dataUrl;
  link.download = item.name || 'screenshot.png';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function shareWithMedia(mediaItems: TicketMediaItem[], text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }

  try {
    const files: File[] = [];
    for (const item of mediaItems) {
      const res = await fetch(item.dataUrl);
      const blob = await res.blob();
      files.push(new File([blob], item.name, { type: item.mimeType || blob.type }));
    }

    if (files.length > 0 && navigator.canShare && navigator.canShare({ files })) {
      await navigator.share({ files, text });
      return true;
    }

    return false;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return true;
    }
    // Blocked by iframe Permissions-Policy or unsupported desktop target -> let caller run connected clipboard fallback
    return false;
  }
}

export function exportTicketsToCsv(tickets: FormattedTicket[]): void {
  const headers = [
    'Sr. No.',
    'Type',
    'Module',
    'URL',
    'Description',
    'Screenshot / Video',
  ];

  const escapeCsv = (val: string) => {
    const clean = val.replace(/\r?\n/g, ' ');
    if (/[",]/.test(clean)) {
      return `"${clean.replace(/"/g, '""')}"`;
    }
    return clean;
  };

  const rows = tickets.map((t) =>
    [
      t.srNo,
      t.type,
      t.module,
      t.url,
      t.description,
      t.screenshotVideo,
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `qa-erp-tickets-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file data.'));
    reader.readAsDataURL(blob);
  });
}

export async function readFileAsAttachment(file: File): Promise<MediaAttachment> {
  const maxBytes = 20 * 1024 * 1024; // 20 MB cap for inline base64 payload
  if (file.size > maxBytes) {
    throw new Error(`"${file.name}" exceeds the 20 MB upload limit.`);
  }

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const name = file.name || `pasted-media-${Date.now()}.png`;

  // Compress large images (> 300 KB or > 1440px) for fast upload & inference while keeping UI text crisp
  if (file.type.startsWith('image/') && file.size > 300 * 1024) {
    try {
      const previewUrl = URL.createObjectURL(file);
      const img = await loadImage(previewUrl);
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const maxDim = 1440;
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const compressedBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', 0.88)
        );
        if (compressedBlob && compressedBlob.size < file.size) {
          URL.revokeObjectURL(previewUrl);
          const compressedUrl = URL.createObjectURL(compressedBlob);
          const data = await readBlobAsBase64(compressedBlob);
          return {
            id,
            name,
            mimeType: 'image/jpeg',
            data,
            previewUrl: compressedUrl,
            size: compressedBlob.size,
          };
        }
      }
      URL.revokeObjectURL(previewUrl);
    } catch {
      // Fall back to raw file below if canvas compression fails
    }
  }

  const data = await readBlobAsBase64(file);
  const mimeType = file.type || 'image/png';
  const previewUrl = URL.createObjectURL(file);

  return {
    id,
    name,
    mimeType,
    data,
    previewUrl,
    size: file.size,
  };
}

export interface SamplePreset {
  label: string;
  text: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    label: 'ERP Bug + URL',
    text: 'https://erpconsolebeta.agcm89.in/operations/manufacturing_mrp.php?proposal=24&source_order=35\nraw material qty showing 0 after saving proposal #24 from source order 35, expected 120 pcs. save button also spins forever on retry',
  },
  {
    label: 'Multi-Item QA',
    text: '1) https://erpconsolebeta.agcm89.in/sales/customer_invoice.php - tax total calculates 18% twice when discount % is applied, invoice #INV-904\n2) https://erpconsolebeta.agcm89.in/inventory/stock_ledger.php - pls add warehouse filter dropdown and export excel button\n3) On vendor payment approval modal, clicking Reject does not ask for rejection remarks and throws 500 error (video: https://loom.com/share/89ab12cd)',
  },
  {
    label: 'Feature Request',
    text: 'https://erpconsolebeta.agcm89.in/procurement/purchase_order_register.php\nclient wants a new column for Pending GRN Qty and a date-range filter by Expected Delivery Date so buyers can track delayed POs.',
  },
];
