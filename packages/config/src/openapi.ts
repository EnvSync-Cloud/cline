import { API_VERSION } from "./constants.js";

/** Public REST description. GraphQL is intentionally absent. */
export const openapiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Cline API",
    version: API_VERSION,
    description: "Single-workspace REST API. Authenticate with a session cookie, a personal API key (cln_pat_), or an OAuth access token (cln_oat_).",
  },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: {
      bearer: { type: "http", scheme: "bearer" },
    },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: { code: { type: "string" }, message: { type: "string" } },
            required: ["code", "message"],
          },
        },
      },
    },
  },
  security: [{ bearer: [] }],
  paths: {
    "/openapi.json": { get: { summary: "This document", security: [] } },
    "/issues": { get: { summary: "List issues" }, post: { summary: "Create an issue" } },
    "/issues/{id}": { get: { summary: "Get an issue" }, patch: { summary: "Update an issue" }, delete: { summary: "Trash an issue" } },
    "/issues/{id}/comments": { get: { summary: "List comments" }, post: { summary: "Create a comment" } },
    "/issues/{id}/relations": { get: { summary: "List relations" }, post: { summary: "Link an issue" } },
    "/issues/{id}/relations/{relationId}": { delete: { summary: "Remove a relation" } },
    "/issues/{id}/activity": { get: { summary: "List activity" } },
    "/projects": { get: { summary: "List projects" }, post: { summary: "Create a project" } },
    "/projects/{id}": { get: { summary: "Get a project" }, patch: { summary: "Update a project" } },
    "/project-updates": { get: { summary: "List project updates" }, post: { summary: "Post a project update" } },
    "/teams": { get: { summary: "List teams" } },
    "/teams/{id}/members": { get: { summary: "List team members" } },
    "/team-members": { get: { summary: "List members of a team (teamId query)" } },
    "/documents": { get: { summary: "List document metadata" } },
    "/documents/{id}": { get: { summary: "Document metadata and plain text" } },
    "/labels": { get: { summary: "List labels" }, post: { summary: "Create a label" } },
    "/users": { get: { summary: "List users" } },
    "/users/me": { get: { summary: "Current user" } },
    "/cycles": { get: { summary: "List cycles" } },
    "/initiatives": { get: { summary: "List initiatives" } },
    "/views": { get: { summary: "List saved views" } },
    "/releases": { get: { summary: "List releases" } },
    "/webhooks": { get: { summary: "List app webhook endpoints and recent deliveries" } },
  },
} as const;