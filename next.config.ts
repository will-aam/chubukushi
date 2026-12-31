import crypto from "node:crypto";
import type { NextConfig } from "next";

const pwaBuildId =
  process.env.VERCEL_DEPLOYMENT_ID ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;

const config: NextConfig = {
  devIndicators: false,
  env: {
    PWA_BUILD_ID: pwaBuildId,
    NEXT_PUBLIC_PWA_BUILD_ID: pwaBuildId,
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2678400,
    deviceSizes: [640, 750, 828, 1080, 1200, 1600],
    imageSizes: [48, 64, 96, 128, 256, 384],
    localPatterns: [
      { pathname: "/assets/**", search: "" },
      { pathname: "/logo.png", search: "" },
      { pathname: "/capas/**", search: "" },
      { pathname: "/arquivos/*/cover" },
    ],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
      {
        source: "/site.webmanifest",
        headers: [
          {
            key: "Content-Type",
            value: "application/manifest+json; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, must-revalidate",
          },
        ],
      },
    ];
  },
};

export default config;
