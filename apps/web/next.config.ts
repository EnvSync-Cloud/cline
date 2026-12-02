import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@cline/ui"],
  serverExternalPackages: [
    "postgres",
    "yjs",
    "nodemailer",
    "ioredis",
    "openid-client",
    "@aws-sdk/client-s3",
    "@aws-sdk/s3-request-presigner",
    "@cline/db",
    "@cline/helpers",
    "@cline/cache",
    "@cline/config",
    "@cline/integrations",
    "sharp",
    "posthog-node",
  ],
  webpack: (config, { isServer, nextRuntime }) => {
    if (isServer && nextRuntime !== "edge") {
      config.externals.push(({ request }: { request?: string }, callback: (error?: Error | null, result?: string) => void) => {
        if (!request) return callback();
        const workspaceServerPackage = request.startsWith("@cline/") && !request.startsWith("@cline/ui");
        if (workspaceServerPackage || request === "postgres" || request === "nodemailer" || request === "openid-client" || request === "posthog-node" || request.startsWith("posthog-node/") || request.startsWith("@aws-sdk/")) {
          return callback(null, `commonjs ${request}`);
        }
        callback();
      });
    }
    return config;
  },
};

export default nextConfig;
