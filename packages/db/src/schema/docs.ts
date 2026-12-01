// TODO: Drizzle schema for Confluence-style docs. Zero `tenant_id`.
// - folders (space / folder tree, drag-and-drop ordering)
// - docs (standalone BlockSuite documents)
// - doc_permissions (per-folder/doc RBAC overrides)
// - doc_yjs_snapshots (persisted Yjs state; public views must never serve live Yjs)
// - doc_comments (block-anchored inline review comments)
// - public_snapshots (published static HTML/MDX export; visibility internal | public)
// Left for local Grok CLI TeachX. Do not implement the real tables here.

export {};
