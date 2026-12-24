export const audioLimit = 100 * 1024 * 1024;

export const cloudAudioFormats = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
} as const;

export type AudioMode = "local" | "r2" | "unavailable";

export function cloudAudioExtension(filename: string) {
  const extension = filename.split(".").at(-1)?.toLowerCase();
  return filename.includes(".") && (extension === "mp3" || extension === "m4a") ? extension : null;
}

export function isAudioBlobPath(pathname: string) {
  return /^study-audio\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\.(mp3|m4a)$/.test(pathname);
}
