export type TicketType = 'Issue / Defect' | 'New Requirement';

export interface TicketMediaItem {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
}

export interface FormattedTicket {
  id: string;
  srNo: string;
  type: TicketType;
  module: string;
  url: string;
  description: string;
  screenshotVideo: string;
  createdAt: string;
  attachmentNames?: string[];
  media?: TicketMediaItem[];
}

export interface HistoryEntry {
  id: string;
  createdAt: string;
  rawInput: string;
  tickets: FormattedTicket[];
}

export interface MediaAttachment {
  id: string;
  name: string;
  mimeType: string;
  data: string; // base64 without data URL prefix
  previewUrl: string;
  size: number;
}

export interface FormatTicketsResponse {
  tickets: Array<{
    srNo: string;
    type: TicketType;
    module: string;
    url: string;
    description: string;
    screenshotVideo: string;
  }>;
  markdown: string;
}
