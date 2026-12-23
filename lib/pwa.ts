// Bump this version whenever PWA icons or site.webmanifest change to bust OS/browser caches.
export const PWA_ASSET_VERSION = "2";

export function withPwaVersion(path: string): string {
  return `${path}?v=${PWA_ASSET_VERSION}`;
}
