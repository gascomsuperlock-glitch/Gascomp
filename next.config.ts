import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  headers() {
    return [
      {
        source: "/admin/main-site/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          {
            key: "Content-Security-Policy",
            value:
              "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
          },
        ],
      },
    ];
  },
  serverExternalPackages: ["@ffmpeg/core", "mysql2"],
  outputFileTracingIncludes: {
    "/admin/tiket/*/lampiran/*": [
      "./src/features/warranty/server/video-preview-worker.mjs",
      "./node_modules/@ffmpeg/core/dist/umd/*",
      "./node_modules/@ffmpeg/core/package.json",
    ],
    "/care-direct/reports": [
      "./src/shared/media/server/video-inspection-worker.mjs",
      "./node_modules/@ffmpeg/core/dist/umd/*",
      "./node_modules/@ffmpeg/core/package.json",
    ],
    "/warranty/claims": [
      "./src/shared/media/server/video-inspection-worker.mjs",
      "./node_modules/@ffmpeg/core/dist/umd/*",
      "./node_modules/@ffmpeg/core/package.json",
    ],
    "/klaim-garansi": [
      "./src/shared/media/server/video-inspection-worker.mjs",
      "./node_modules/@ffmpeg/core/dist/umd/*",
      "./node_modules/@ffmpeg/core/package.json",
    ],
  },
  redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "bantuan\\.gascompsuperlock\\.com" }],
        destination: "https://support.gascompsuperlock.com/:path*",
        permanent: true,
      },
    ];
  },
  experimental: {
    serverActions: {
      // Allow a 50 MB video, a 4 MB invoice, four 4 MB photos, and multipart overhead.
      bodySizeLimit: "72mb",
    },
  },
};

export default nextConfig;
