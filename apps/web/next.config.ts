import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@cline/ui"],
  serverExternalPackages: ["postgres", "yjs"],
};

export default nextConfig;
