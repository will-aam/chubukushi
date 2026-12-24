import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "react-h5-audio-player/lib/styles.css";
import "./globals.css";
import { PWAUpdater } from "../components/pwa-updater";
import { withPwaVersion } from "../lib/pwa";

export const viewport: Viewport = {
  themeColor: "#080808",
};

function resolveMetadataBase(): URL {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ||
    "http://127.0.0.1:3000";
  try {
    return new URL(raw);
  } catch {
    return new URL("http://127.0.0.1:3000");
  }
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: "Chubukushi",
    template: "%s · Chubukushi",
  },
  description: "Seu caderno de estudos em texto e áudio.",
  openGraph: {
    siteName: "Chubukushi",
    locale: "pt_BR",
    type: "website",
  },
  manifest: withPwaVersion("/site.webmanifest"),
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Chubukushi",
  },
  icons: {
    icon: [
      { url: withPwaVersion("/favicon.ico"), sizes: "any" },
      { url: withPwaVersion("/android-chrome-192x192.png"), sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: withPwaVersion("/apple-touch-icon.png"), sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <PWAUpdater />
      </body>
    </html>
  );
}
