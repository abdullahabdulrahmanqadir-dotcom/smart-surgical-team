import { CV_LIMIT, CV_TYPES } from "./observership";

export function validCvBytes(bytes: Uint8Array, type: string) {
  if (bytes.length < 12 || bytes.length > CV_LIMIT) return false;
  const decoder = new TextDecoder();
  if (type === CV_TYPES.pdf) {
    return decoder.decode(bytes.subarray(0, 8)).startsWith("%PDF-") &&
      decoder.decode(bytes.subarray(Math.max(0, bytes.length - 1024))).trimEnd().endsWith("%%EOF");
  }
  if (type !== CV_TYPES.docx) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50) return false;
  // Inspect names in the ZIP central directory without inflating applicant content.
  const boundary = Math.max(0, bytes.length - 65557);
  for (let offset = bytes.length - 22; offset >= boundary; offset--) {
    if (view.getUint32(offset, true) !== 0x06054b50 || offset + 22 + view.getUint16(offset + 20, true) !== bytes.length) continue;
    const start = view.getUint32(offset + 16, true);
    const end = start + view.getUint32(offset + 12, true);
    if (end !== offset || start > end || view.getUint32(offset + 4, true) !== 0) return false;
    let contentTypes = false;
    let document = false;
    for (let entry = start; entry + 46 <= end;) {
      if (view.getUint32(entry, true) !== 0x02014b50 || view.getUint16(entry + 8, true) & 1) return false;
      const nameEnd = entry + 46 + view.getUint16(entry + 28, true);
      const next = nameEnd + view.getUint16(entry + 30, true) + view.getUint16(entry + 32, true);
      if (next > end) return false;
      const name = decoder.decode(bytes.subarray(entry + 46, nameEnd));
      if (name.toLowerCase().endsWith("vbaproject.bin")) return false;
      contentTypes ||= name === "[Content_Types].xml";
      document ||= name === "word/document.xml";
      entry = next;
    }
    return contentTypes && document;
  }
  return false;
}
