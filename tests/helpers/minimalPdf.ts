function escapePdfText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export interface PdfPositionedCell {
  x: number;
  y: number;
  text: string;
}

/**
 * Generates a valid, uncompressed PDF 1.4 document with positioned Type1 Helvetica text spans.
 * Useful for verifying pdfjs-dist Y-coordinate row clustering without network or binary fixtures.
 */
export function createTextPdf(rows: PdfPositionedCell[][]): Uint8Array {
  const ops: string[] = [];
  for (const row of rows) {
    for (const cell of row) {
      ops.push(
        `BT /F1 10 Tf 1 0 0 1 ${cell.x.toFixed(1)} ${cell.y.toFixed(
          1
        )} Tm (${escapePdfText(cell.text)}) Tj ET`
      );
    }
  }
  const streamBody = `${ops.join('\n')}\n`;
  const streamByteLen = Buffer.byteLength(streamBody, 'latin1');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamBody}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  const header = '%PDF-1.4\n';
  let body = header;
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'latin1');
  const xrefLines = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets
      .slice(1)
      .map((off) => `${String(off).padStart(10, '0')} 00000 n \n`),
  ];

  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  const fullPdf = body + xrefLines.join('') + trailer;
  return new Uint8Array(Buffer.from(fullPdf, 'latin1'));
}
