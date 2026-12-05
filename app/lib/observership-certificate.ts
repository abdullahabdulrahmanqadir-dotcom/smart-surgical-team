import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";
import { certificateVerificationUrl, type Award } from "./observership";

export async function renderCertificate(award: Award, origin: string, fontBytes: Uint8Array) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: true });
  doc.setTitle("Smart Surgical Team | Certificate of Completion");
  doc.setAuthor("Smart Surgical Team");
  doc.setCreationDate(new Date(award.issued_at));
  doc.setModificationDate(new Date(award.issued_at));

  const width = 842;
  const height = 595;
  const page = doc.addPage([width, height]);
  const teal = rgb(0.05, 0.22, 0.22);
  const copper = rgb(0.60, 0.34, 0.16);
  const light = rgb(0.96, 0.95, 0.91);
  const muted = rgb(0.24, 0.34, 0.34);

  const center = (value: string, y: number, initialSize: number, color = teal, face: PDFFont = font) => {
    const text = value.replace(/[\r\n\t]/g, " ").trim();
    const available = width - 148;
    const measured = face.widthOfTextAtSize(text, initialSize);
    const size = measured > available ? initialSize * available / measured : initialSize;
    const x = (width - face.widthOfTextAtSize(text, size)) / 2;
    page.drawText(text, { x, y, size, color, font: face });
  };
  const { name, unit, startDate, endDate, supervisor, supervisorTitle } = award.snapshot;
  page.drawRectangle({ x: 0, y: 0, width, height, color: light });
  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: teal, borderWidth: 1.2 });
  page.drawRectangle({ x: 30, y: 30, width: width - 60, height: height - 60, borderColor: copper, borderWidth: 0.5 });
  center("SMART SURGICAL TEAM", 507, 15, teal);
  center("فريق سمارت الجراحي", 479, 15, muted);
  center("Certificate of Completion", 419, 38);
  center("شهادة إتمام", 377, 28);
  page.drawLine({ start: { x: width / 2 - 43, y: 348 }, end: { x: width / 2 + 43, y: 348 }, thickness: 1, color: copper });
  center(name, 306, 32);
  center("Surgical Observership", 262, 17);
  center("برنامج الملاحظة الجراحية", 232, 17);
  center(unit, 199, 15, muted);
  center(`${startDate}  /  ${endDate}`, 171, 14, muted);
  center(supervisor, 112, 17);
  center(supervisorTitle, 91, 11, muted);
  center("Approved and signed by the placement supervisor", 69, 10, muted);
  page.drawText(`Issued: ${award.issued_at.slice(0, 10)}`, { x: 52, y: 71, size: 8, font, color: muted });
  page.drawText(`Verification code: ${award.code}`, { x: 52, y: 57, size: 8, font, color: muted });

  const verificationUrl = certificateVerificationUrl(origin, "en", award.code);
  const qr = QRCode.create(verificationUrl, { errorCorrectionLevel: "M" });
  const size = 77 / (qr.modules.size + 8);
  const x = width - 127;
  const y = 49;
  page.drawRectangle({ x, y, width: 77, height: 77, color: rgb(1, 1, 1) });
  for (let row = 0; row < qr.modules.size; row++) {
    for (let col = 0; col < qr.modules.size; col++) {
      if (qr.modules.get(row, col)) page.drawRectangle({
        x: x + (col + 4) * size, y: y + (qr.modules.size - row + 3) * size,
        width: size + 0.015, height: size + 0.015, color: teal,
      });
    }
  }
  return doc.save();
}
