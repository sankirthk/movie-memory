import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  logging: {
    browserToTerminal: true,
    incomingRequests: true,
  },
  images: {
    remotePatterns: [
      { hostname: "ui-avatars.com" },
      { hostname: "lh3.googleusercontent.com" },
    ],
  },
};

export default nextConfig;
