import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "react-h5-audio-player/lib/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Estudo em Faixa",
  description: "Seu caderno de estudos em texto e áudio.",
  icons: { icon: { url: "/logo.png", type: "image/png" } },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
