import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "react-h5-audio-player/lib/styles.css";
import "./globals.css";
import { PWAUpdater } from "../components/pwa-updater";
import { withPwaVersion } from "../lib/pwa";

export const viewport: Viewport = {
  themeColor: "#080808",
};

export const metadata: Metadata = {
  title: "Chubukushi",
  description: "Seu caderno de estudos em texto e áudio.",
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
