export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_DIMENSION = 4096;
export type ImageKind = 'png' | 'jpeg' | 'gif' | 'webp';
export const MIME_BY_KIND: Record<ImageKind, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};
export type Checked =
  | { ok: true; kind: ImageKind; width: number; height: number }
  | { ok: false; error: string };

const u16be = (b: Uint8Array, o: number) => (b[o]! << 8) | b[o + 1]!;
const u16le = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32be = (b: Uint8Array, o: number) =>
  ((b[o]! << 24) | (b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!) >>> 0;
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));

/**
 * Checks the actual bytes, never the file name or the type the browser claimed. Only PNG, JPEG, GIF
 * and WebP pass; SVG and anything else is refused because it can carry scripts or links.
 */
export function checkImage(bytes: Uint8Array): Checked {
  if (bytes.length === 0) return { ok: false, error: 'The file is empty.' };
  if (bytes.length > MAX_UPLOAD_BYTES) return { ok: false, error: 'The file is larger than 2 MB.' };
  let kind: ImageKind | null = null;
  let width = 0,
    height = 0;
  if (
    bytes.length > 24 &&
    ascii(bytes, 1, 3) === 'PNG' &&
    bytes[0] === 0x89 &&
    ascii(bytes, 12, 4) === 'IHDR'
  ) {
    kind = 'png';
    width = u32be(bytes, 16);
    height = u32be(bytes, 20);
  } else if (bytes.length > 10 && (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a')) {
    kind = 'gif';
    width = u16le(bytes, 6);
    height = u16le(bytes, 8);
  } else if (bytes.length > 30 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    kind = 'webp';
    const chunk = ascii(bytes, 12, 4);
    if (chunk === 'VP8 ') {
      width = u16le(bytes, 26) & 0x3fff;
      height = u16le(bytes, 28) & 0x3fff;
    } else if (chunk === 'VP8L') {
      const bits = bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
    } else if (chunk === 'VP8X') {
      width = (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)) + 1;
      height = (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)) + 1;
    }
  } else if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    kind = 'jpeg';
    let o = 2;
    while (o + 9 < bytes.length) {
      if (bytes[o] !== 0xff) {
        o++;
        continue;
      }
      const marker = bytes[o + 1]!;
      if (marker === 0xff) {
        o++;
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        o += 2;
        continue;
      }
      const len = u16be(bytes, o + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        height = u16be(bytes, o + 5);
        width = u16be(bytes, o + 7);
        break;
      }
      o += 2 + len;
    }
  }
  if (!kind)
    return { ok: false, error: 'Only PNG, JPEG, GIF and WebP images are accepted. SVG files are not.' };
  if (!width || !height)
    return { ok: false, error: 'The image size could not be read. The file may be damaged.' };
  if (width > MAX_DIMENSION || height > MAX_DIMENSION)
    return { ok: false, error: `The image is larger than ${MAX_DIMENSION} by ${MAX_DIMENSION} pixels.` };
  return { ok: true, kind, width, height };
}
