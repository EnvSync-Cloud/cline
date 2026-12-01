// TODO: key builders for extracted doc text cache & search result cache.
// Left for local Grok CLI TeachX. Do not invent a second cache key scheme elsewhere.

export function docTextKey(_docId: string): string {
  // TODO: return a stable key for cached extracted Yjs/plain text of a doc.
  throw new Error("Not implemented: @cline/cache doc text key builder");
}

export function searchResultKey(_query: string): string {
  // TODO: return a stable key for a cached search result set.
  throw new Error("Not implemented: @cline/cache search result key builder");
}
