/// <reference lib="webworker" />

import type { DocumentInitParameters, TextItem } from 'pdfjs-dist/types/src/display/api';
import {
  clusterPdfTextItems,
  MAX_CLIENT_FILE_BYTES,
  parseCsvStartList,
  parseRowsToStartList,
  type PdfTextItemLike,
} from './parser';
import type {
  ParsedStartListResult,
  StartListWorkerRequest,
  StartListWorkerResponse,
} from './types';

const MAX_PDF_PAGES = 20;

type HardenedDocumentInitParameters = DocumentInitParameters & {
  isEvalSupported?: boolean;
  enableScripting?: boolean;
};

function isTextItem(item: unknown): item is TextItem {
  return (
    typeof item === 'object' &&
    item !== null &&
    'str' in item &&
    'transform' in item
  );
}

async function parsePdfBufferLocally(
  buffer: ArrayBuffer
): Promise<ParsedStartListResult> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    '/workers/pdf.worker.min.mjs',
    self.location.origin
  ).href;

  const initParams: HardenedDocumentInitParameters = {
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    enableScripting: false,
    disableFontFace: true,
    useSystemFonts: false,
    isOffscreenCanvasSupported: false,
    disableWorkerRendering: true,
    verbosity: 0,
  };

  const loadingTask = pdfjs.getDocument(initParams);
  let doc: Awaited<typeof loadingTask.promise> | null = null;

  try {
    doc = await loadingTask.promise;
    const totalPages = Math.min(doc.numPages, MAX_PDF_PAGES);
    const allRows: string[][] = [];

    for (let pageNo = 1; pageNo <= totalPages; pageNo += 1) {
      const page = await doc.getPage(pageNo);
      try {
        const textContent = await page.getTextContent();
        const items: PdfTextItemLike[] = [];
        for (const rawItem of textContent.items) {
          if (isTextItem(rawItem)) {
            items.push({
              str: rawItem.str,
              transform: rawItem.transform as number[],
              height: rawItem.height,
              width: rawItem.width,
            });
          }
        }
        const pageRows = clusterPdfTextItems(items);
        allRows.push(...pageRows);
      } finally {
        page.cleanup();
      }
    }

    return parseRowsToStartList(allRows, 'pdf');
  } finally {
    await doc?.cleanup(false).catch(() => undefined);
    await loadingTask.destroy().catch(() => undefined);
  }
}

self.addEventListener(
  'message',
  async (event: MessageEvent<StartListWorkerRequest>) => {
    const { id, buffer, fileKind } = event.data;
    let result: ParsedStartListResult;

    try {
      if (!buffer || buffer.byteLength === 0) {
        result = {
          ok: false,
          code: 'empty_file',
          detail: 'Selected file is empty.',
        };
      } else if (buffer.byteLength > MAX_CLIENT_FILE_BYTES) {
        result = {
          ok: false,
          code: 'file_too_large',
          detail: 'Start list file exceeds the 10 MB browser safety limit.',
        };
      } else if (fileKind === 'csv') {
        const decoded = new TextDecoder('utf-8').decode(buffer);
        result = parseCsvStartList(decoded);
      } else if (fileKind === 'pdf') {
        result = await parsePdfBufferLocally(buffer);
      } else {
        result = {
          ok: false,
          code: 'unsupported_format',
          detail: 'Unsupported start-list format. Upload a FIS PDF or CSV/TSV file.',
        };
      }
    } catch {
      result = {
        ok: false,
        code: 'pdf_parse_failed',
        detail:
          'Unable to extract text rows from this PDF locally. Try exporting a text-based PDF or CSV.',
      };
    }

    const response: StartListWorkerResponse = { id, result };
    self.postMessage(response);
  }
);
