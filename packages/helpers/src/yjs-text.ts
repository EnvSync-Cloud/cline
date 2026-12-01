import * as Y from "yjs";

function visit(value: unknown, parts: string[], found: { text: Y.Text | null }): void {
  if (value instanceof Y.Text) {
    if (!found.text) found.text = value;
    const text = value.toString().replace(/\u0000/g, "").trim();
    if (text) parts.push(text);
    return;
  }
  if (value instanceof Y.XmlText) {
    const text = value.toString().replace(/\u0000/g, "").trim();
    if (text) parts.push(text);
    return;
  }
  if (value instanceof Y.Map || value instanceof Y.Array) {
    value.forEach((child) => visit(child, parts, found));
    return;
  }
  if (value instanceof Y.XmlFragment || value instanceof Y.XmlElement) {
    for (const child of value.toArray()) visit(child, parts, found);
    if (value instanceof Y.XmlElement) {
      for (const attr of Object.values(value.getAttributes())) visit(attr, parts, found);
    }
  }
}

export function extractPlainText(state: Uint8Array): string {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    const parts: string[] = [];
    const found = { text: null as Y.Text | null };
    doc.share.forEach((value) => visit(value, parts, found));
    return parts.join("\n");
  } finally {
    doc.destroy();
  }
}

/** Replace the first Y.Text in a BlockSuite snapshot, or create a fallback text node. */
export function replaceDocumentPlainText(state: Uint8Array | null, text: string): Uint8Array {
  const doc = new Y.Doc();
  try {
    if (state && state.byteLength > 0) Y.applyUpdate(doc, state);
    const found = { text: null as Y.Text | null };
    doc.share.forEach((value) => visit(value, [], found));
    const target = found.text ?? doc.getText("cline-plain");
    const current = target.toString();
    if (current.length > 0) target.delete(0, current.length);
    if (text.length > 0) target.insert(0, text);
    return Y.encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}
