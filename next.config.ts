import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: [
    "**.run.app",
    "**.usercontent.goog",
    "**.googleusercontent.com",
    "**.aistudio.google.com",
    "aistudio.google.com",
    "127.0.0.1",
  ],
  // Keep Turbopack scoped to this project even if a parent directory has a
  // lockfile (a common local setup).
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
