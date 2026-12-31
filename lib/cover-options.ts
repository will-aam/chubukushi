export const coverPresets = [
  { id: "aprendizagem", label: "Aprendizagem", image: "/assets/memoria.webp" },
  { id: "ideias", label: "Ideias", image: "/assets/sistemas.webp" },
  { id: "tecnologia", label: "Tecnologia", image: "/assets/javascript.webp" },
  { id: "audio", label: "Áudio", image: "/assets/vinil.webp" },
  { id: "liquid", label: "Liquid", image: "/assets/liquid.webp" },
] as const;

export const coverLimit = 5 * 1024 * 1024;
export const coverFormats = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
} as const;

export function coverPreset(id: string | null | undefined) {
  return coverPresets.find((item) => item.id === id);
}

export function coverExtension(filename: string) {
  const extension = filename.split(".").at(-1)?.toLowerCase();
  return filename.includes(".") && extension && Object.hasOwn(coverFormats, extension)
    ? extension as keyof typeof coverFormats : null;
}

export function isCoverFilename(value: string) {
  return /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\.(jpe?g|png|webp|avif)$/.test(value);
}

export function isCoverBlobPath(pathname: string) {
  return pathname.startsWith("study-covers/") && isCoverFilename(pathname.slice("study-covers/".length));
}

export const defaultCoverPresetId = "audio" as const;
export const defaultCoverImage = "/assets/vinil.webp" as const;

export function coverImage(reference?: string | null) {
  if (!reference) return null;
  if (/^\/arquivos\/[a-z\d-]+\/cover\?v=[a-z\d.-]+$/i.test(reference)) return reference;
  return coverPreset(reference)?.image ?? (isCoverFilename(reference) ? "/capas/" + reference : null);
}

export function resolveStudyCover(reference?: string | null): { image: string; isPreset: boolean } {
  const image = coverImage(reference);
  const preset = coverPreset(reference);
  if (image) return { image, isPreset: Boolean(preset) };
  return { image: defaultCoverImage, isPreset: true };
}
