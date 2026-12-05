import { CV_LIMIT, CV_TYPES } from "./observership";

/**
 * PDF features that run code or carry other files. A CV never needs them, and
 * with no antivirus scanner in front of staff (owner's choice, 2026-12-05) they
 * are the main ways a PDF delivers malware, so a file that uses one is refused
 * and the applicant is asked to export a plain PDF.
 */
const BLOCKED = new Set(["JavaScript", "JS", "Launch", "EmbeddedFile", "EmbeddedFiles", "RichMedia", "XFA"]);
const LONGEST = 13;
/** PDF delimiters and white space: where a name ends. */
const DELIMITER = new Uint8Array(256);
for (const code of [0, 9, 10, 12, 13, 32, 37, 40, 41, 47, 60, 62, 91, 93, 123, 125]) DELIMITER[code] = 1;
/** First byte of a blocked name, or "#" when that byte is hex-escaped. */
const FIRST = new Uint8Array(256);
for (const char of "JLERX#") FIRST[char.charCodeAt(0)] = 1;

function hexValue(code: number) {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}

/**
 * True when the file names a blocked feature. Works on the raw bytes with
 * native indexOf hops between "/" so a 10 MB file costs a few ms of Worker CPU
 * (a decoded-string regex cost ~55 ms). Hex escapes are decoded (/J#53 is /JS).
 * Limitation: names inside compressed object streams are not inflated; the
 * browser's sandboxed PDF viewer, which staff use to open CVs, is the second layer.
 */
export function hasActiveContent(bytes: Uint8Array) {
  const end = bytes.length;
  for (let slash = bytes.indexOf(47); slash !== -1; slash = bytes.indexOf(47, slash + 1)) {
    if (!FIRST[bytes[slash + 1]]) continue;
    let name = "";
    let at = slash + 1;
    while (at < end && !DELIMITER[bytes[at]] && name.length <= LONGEST) {
      let code = bytes[at];
      if (code === 35 && at + 2 < end) {
        const high = hexValue(bytes[at + 1]);
        const low = hexValue(bytes[at + 2]);
        if (high >= 0 && low >= 0) { code = high * 16 + low; at += 2; }
      }
      name += String.fromCharCode(code);
      at++;
    }
    if ((at >= end || DELIMITER[bytes[at]]) && BLOCKED.has(name)) return true;
  }
  return false;
}

export type CvCheck = "ok" | "invalid" | "unsafe";

/** Structural check of an uploaded CV: a real PDF, within the size limit, with no active content. */
export function checkCv(bytes: Uint8Array, type: string): CvCheck {
  if (type !== CV_TYPES.pdf || bytes.length < 12 || bytes.length > CV_LIMIT) return "invalid";
  const decode = (part: Uint8Array) => new TextDecoder("latin1").decode(part);
  if (decode(bytes.subarray(0, 5)) !== "%PDF-" || !decode(bytes.subarray(-1024)).trimEnd().endsWith("%%EOF")) return "invalid";
  return hasActiveContent(bytes) ? "unsafe" : "ok";
}
