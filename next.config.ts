import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./src/lib/csp";
import { checkEnv } from "./src/lib/env-schema";

// Runs for dev, build and start, after .env files are loaded.
checkEnv(process.env);

const securityHeaders = [
  // For prerendered pages. src/proxy.ts replaces it with a stricter one on the rest.
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Browsers must always see the newest service worker.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default nextConfig;
