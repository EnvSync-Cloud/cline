const DOC_PREFIX = "doc:";

export function docChannelName(docId: string): string {
  return `${DOC_PREFIX}${docId}`;
}

export function parseDocChannelName(name: string): string | null {
  if (!name.startsWith(DOC_PREFIX)) return null;
  const id = name.slice(DOC_PREFIX.length);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
