export const SIGNATURE_BYTES = 64;

const AVIF_BRANDS = new Set(["avif", "avis"]);
const IMAGE_CONTAINER_BRANDS = new Set(["avif", "avis", "mif1", "msf1", "heic", "heix", "hevc", "hevx"]);
const MP4_AUDIO_BRANDS = new Set([
  "M4A ",
  "M4B ",
  "M4P ",
  "mp41",
  "mp42",
  "isom",
  "iso2",
  "iso5",
  "iso6",
  "dash",
  "qt  ",
  "3gp4",
  "3gp5",
  "3gp6",
  "NDAS",
]);

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  let result = "";
  for (let i = start; i < start + length; i++) {
    result += String.fromCharCode(bytes[i]);
  }
  return result;
}

function readFtypBrands(bytes: Uint8Array): { majorBrand: string; brands: string[] } | null {
  if (bytes.length < 12 || readAscii(bytes, 4, 4) !== "ftyp") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declaredSize = view.getUint32(0, false);
  const limit = declaredSize >= 12 ? Math.min(declaredSize, bytes.length) : bytes.length;
  const majorBrand = readAscii(bytes, 8, 4);
  const brands = [majorBrand];
  for (let offset = 16; offset + 4 <= limit; offset += 4) {
    brands.push(readAscii(bytes, offset, 4));
  }
  return { majorBrand, brands };
}

export function matchesFileSignature(bytes: Uint8Array, contentType: string): boolean {
  switch (contentType) {
    case "image/jpeg":
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

    case "image/png":
      return (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );

    case "image/webp":
      return bytes.length >= 12 && readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WEBP";

    case "image/avif": {
      const ftyp = readFtypBrands(bytes);
      return Boolean(ftyp && ftyp.brands.some((brand) => AVIF_BRANDS.has(brand)));
    }

    case "application/pdf": {
      const offset =
        bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
      return (
        bytes.length >= offset + 5 &&
        bytes[offset] === 0x25 &&
        bytes[offset + 1] === 0x50 &&
        bytes[offset + 2] === 0x44 &&
        bytes[offset + 3] === 0x46 &&
        bytes[offset + 4] === 0x2d
      );
    }

    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return (
        bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        bytes[2] === 0x03 &&
        bytes[3] === 0x04
      );

    case "audio/mpeg": {
      if (bytes.length < 3) return false;
      if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
        if (bytes.length >= 5) return bytes[3] !== 0xff && bytes[4] !== 0xff;
        return true;
      }
      return (
        bytes[0] === 0xff &&
        (bytes[1] & 0xe0) === 0xe0 &&
        (bytes[1] & 0x18) !== 0x08 &&
        (bytes[1] & 0x06) !== 0x00 &&
        (bytes[2] & 0xf0) !== 0xf0 &&
        (bytes[2] & 0x0c) !== 0x0c
      );
    }

    case "audio/mp4": {
      const ftyp = readFtypBrands(bytes);
      if (!ftyp) return false;
      if (IMAGE_CONTAINER_BRANDS.has(ftyp.majorBrand)) return false;
      return ftyp.brands.some((brand) => MP4_AUDIO_BRANDS.has(brand));
    }

    default:
      return false;
  }
}
