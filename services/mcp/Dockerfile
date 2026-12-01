# TODO: Tighten this image (lockfile, production start) once TeachX fills in the MCP server.
FROM node:22-alpine
WORKDIR /app
RUN corepack enable

COPY package.json pnpm-workspace.yaml ./
COPY services/mcp/package.json services/mcp/package.json
COPY services/mcp ./services/mcp

WORKDIR /app/services/mcp
# TODO: add a lockfile and switch to `pnpm install --frozen-lockfile`
RUN pnpm install

EXPOSE 3001
CMD ["pnpm", "dev"]
