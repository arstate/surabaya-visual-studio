import "server-only";

export function sniffImageExt(buf: Buffer): "png" | "jpg" | "webp" | "gif" | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  if (buf.length >= 6 && buf.subarray(0, 3).toString("ascii") === "GIF") {
    return "gif";
  }
  return null;
}

export function sniffVideoExt(buf: Buffer): "mp4" | "webm" | "mov" | null {
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return "webm";
  }
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii").toLowerCase();
    return brand === "qt  " ? "mov" : "mp4";
  }
  return null;
}

export function isPdfBuffer(buf: Buffer): boolean {
  if (buf.length < 5) return false;
  // Standard PDF header is %PDF- at offset 0 (PDF spec allows leading BOM/whitespace within first 1024 bytes)
  const head = buf.subarray(0, Math.min(buf.length, 1024)).toString("latin1");
  return head.indexOf("%PDF-") !== -1 && /^\s*(?:\xef\xbb\xbf)?%PDF-/.test(head);
}

export function isZipBuffer(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}
