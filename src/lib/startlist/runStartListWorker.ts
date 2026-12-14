'use client';

import { MAX_CLIENT_FILE_BYTES } from './parser';
import type {
  ParsedStartListResult,
  StartListSourceKind,
  StartListWorkerRequest,
  StartListWorkerResponse,
} from './types';

const WORKER_TIMEOUT_MS = 20_000;

export function detectStartListFileKind(
  fileName: string,
  mimeType: string,
  headerBytes: Uint8Array
): StartListSourceKind | null {
  const isPdfMagic =
    headerBytes.length >= 5 &&
    headerBytes[0] === 0x25 && // %
    headerBytes[1] === 0x50 && // P
    headerBytes[2] === 0x44 && // D
    headerBytes[3] === 0x46 && // F
    headerBytes[4] === 0x2d; // -

  const lowerName = (fileName || '').trim().toLowerCase();
  const lowerMime = (mimeType || '').trim().toLowerCase();

  if (
    isPdfMagic ||
    lowerName.endsWith('.pdf') ||
    lowerMime === 'application/pdf'
  ) {
    return 'pdf';
  }

  if (
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.tsv') ||
    lowerName.endsWith('.txt') ||
    lowerMime === 'text/csv' ||
    lowerMime === 'text/tab-separated-values' ||
    lowerMime === 'text/plain' ||
    lowerMime === 'application/vnd.ms-excel'
  ) {
    return 'csv';
  }

  return null;
}

export async function parseStartListFileInWorker(
  file: File
): Promise<ParsedStartListResult> {
  if (!file || file.size === 0) {
    return {
      ok: false,
      code: 'empty_file',
      detail: 'Selected file is empty.',
    };
  }

  if (file.size > MAX_CLIENT_FILE_BYTES) {
    return {
      ok: false,
      code: 'file_too_large',
      detail: 'File exceeds the 10 MB browser limit.',
    };
  }

  const buffer = await file.arrayBuffer();
  const header = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
  const fileKind = detectStartListFileKind(file.name, file.type, header);

  if (!fileKind) {
    return {
      ok: false,
      code: 'unsupported_format',
      detail: 'Unsupported file type. Select a .pdf or .csv/.tsv start list.',
    };
  }

  if (typeof Worker === 'undefined') {
    return {
      ok: false,
      code: 'pdf_parse_failed',
      detail: 'Web Workers are unavailable in this browser environment.',
    };
  }

  const worker = new Worker(
    new URL('./startlist.worker.ts', import.meta.url),
    { type: 'module' }
  );

  const reqId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  try {
    return await new Promise<ParsedStartListResult>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({
          ok: false,
          code: 'pdf_parse_failed',
          detail: 'Start-list worker timed out after 20 seconds.',
        });
      }, WORKER_TIMEOUT_MS);

      const finish = (res: ParsedStartListResult) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(res);
      };

      worker.addEventListener(
        'message',
        (ev: MessageEvent<StartListWorkerResponse>) => {
          if (!ev.data || ev.data.id !== reqId) return;
          finish(ev.data.result);
        }
      );

      worker.addEventListener('error', () => {
        finish({
          ok: false,
          code: 'pdf_parse_failed',
          detail: 'Start-list parser worker encountered an error.',
        });
      });

      const message: StartListWorkerRequest = { id: reqId, buffer, fileKind };
      // Transfer ArrayBuffer ownership immediately so raw file bytes leave main-thread memory
      worker.postMessage(message, [buffer]);
    });
  } finally {
    worker.terminate();
  }
}
