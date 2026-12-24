export const COVER_MAX_DIMENSION = 1200;
export const COVER_WEBP_QUALITY = 0.82;
export const COVER_JPEG_FALLBACK_QUALITY = 0.85;
export const ALREADY_SMALL_MODERN_BYTES = 180 * 1024;
const COVER_MAX_BYTES = 5 * 1024 * 1024;

export type CoverCompressionResult = {
  file: File;
  originalSize: number;
  compressedSize: number;
  compressed: boolean;
};

type DecodedImage = {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, targetWidth: number, targetHeight: number) => void;
  cleanup: () => void;
};

async function decodeImage(file: File): Promise<DecodedImage | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  if (typeof Image === "undefined" || typeof URL === "undefined") return null;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.decoding = "async";
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Não foi possível decodificar a imagem."));
      element.src = objectUrl;
    });
    if (!img.naturalWidth || !img.naturalHeight) {
      URL.revokeObjectURL(objectUrl);
      return null;
    }
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    return null;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

function replaceExtension(filename: string, extension: string): string {
  const dot = filename.lastIndexOf(".");
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  return `${base || "capa"}.${extension}`;
}

export async function compressCoverImage(file: File): Promise<CoverCompressionResult> {
  const original: CoverCompressionResult = {
    file,
    originalSize: file.size,
    compressedSize: file.size,
    compressed: false,
  };

  if (typeof document === "undefined" || !file.size) return original;

  const decoded = await decodeImage(file);
  if (!decoded) return original;

  try {
    const scale = Math.min(1, COVER_MAX_DIMENSION / decoded.width, COVER_MAX_DIMENSION / decoded.height);
    if (
      scale === 1 &&
      file.size <= ALREADY_SMALL_MODERN_BYTES &&
      (file.type === "image/webp" || file.type === "image/avif")
    ) {
      return original;
    }

    const targetWidth = Math.max(1, Math.round(decoded.width * scale));
    const targetHeight = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return original;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    decoded.draw(ctx, targetWidth, targetHeight);

    let blob = await canvasToBlob(canvas, "image/webp", COVER_WEBP_QUALITY);
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", COVER_JPEG_FALLBACK_QUALITY);
    }
    if (!blob || (blob.type !== "image/webp" && blob.type !== "image/jpeg")) {
      return original;
    }

    if (scale === 1 && blob.size >= file.size && file.size <= COVER_MAX_BYTES) {
      return original;
    }

    const outputExtension = blob.type === "image/webp" ? "webp" : "jpg";
    const outputFile = new File([blob], replaceExtension(file.name, outputExtension), {
      type: blob.type,
      lastModified: file.lastModified,
    });

    return {
      file: outputFile,
      originalSize: file.size,
      compressedSize: outputFile.size,
      compressed: true,
    };
  } finally {
    decoded.cleanup();
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}
