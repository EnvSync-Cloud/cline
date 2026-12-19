# Cline

Single-org workspace for issues and collaborative documents. One organization, many people. No public signup.

## Requirements

- Node.js 22
- pnpm 9.15.4 (`packageManager` in `package.json`)
- Docker, for Postgres (ParadeDB) and Redis

## First run

```bash
cp .env.example .env
docker compose up
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
pnpm dev:sync
```

`pnpm dev` serves the web app at <http://localhost:3000>. `pnpm dev:sync` serves document sync at <ws://localhost:1234>. `pnpm dev` does not migrate the database.

Optional demo data for the product screens: `pnpm db:seed:demo`. It is safe to run again.

## Layout

```text
apps/web          Next.js app
services/sync     Hocuspocus on :1234
services/mcp      MCP on :3001
packages/*        config, helpers, db, cache, integrations, ui
docs/wiki         area pages for code changes
```

## More

- [Local development](docs/local-development.md)
- [Deploy](docs/deploy.md)
- [Tests](docs/testing.md)
- [Agent guide](AGENTS.md)
