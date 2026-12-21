import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  serverExternalPackages: ["pdfkit", "exceljs"],
  outputFileTracingIncludes: { "/api/export/**": ["./src/assets/fonts/**"], "/api/telegram/**": ["./src/assets/fonts/**"] },
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
        ],
      },
      // Telegram Mini App is rendered inside Telegram's webview
      { source: "/miniapp/:path*", headers: [{ key: "X-Frame-Options", value: "ALLOWALL" }] },
    ];
  },
};

export default nextConfig;
