import { readFileSync, statSync } from "node:fs";
import { parseFig, nodeId } from "openfig-core";

export class FigdevError extends Error {
  constructor(message, code = "ERROR") {
    super(message);
    this.code = code;
  }
}

/** Load and index a local .fig file. Throws FigdevError with a clear message. */
export function loadFig(file) {
  let st;
  try {
    st = statSync(file);
  } catch {
    throw new FigdevError(`file not found: ${file}`, "FILE_NOT_FOUND");
  }
  if (st.isDirectory()) {
    throw new FigdevError(`not a .fig file (it is a directory): ${file}`, "NOT_FIG");
  }
  const data = new Uint8Array(readFileSync(file));
  const isZip = data.length >= 4 && data[0] === 0x50 && data[1] === 0x4b && (data[2] === 0x03 || data[2] === 0x05 || data[2] === 0x07);
  const head = Buffer.from(data.subarray(0, 8)).toString("latin1");
  const isRawCanvas = head.startsWith("fig-");
  if (!isZip && !isRawCanvas) {
    throw new FigdevError(`not a .fig file (not a Figma ZIP archive or canvas binary): ${file}`, "NOT_FIG");
  }
  let doc;
  try {
    doc = parseFig(data);
  } catch (err) {
    throw new FigdevError(`not a .fig file or unsupported .fig format: ${file} (${err && err.message ? err.message : err})`, "NOT_FIG");
  }
  if (!doc || !Array.isArray(doc.nodes) || doc.nodes.length === 0 || !doc.header || !String(doc.header.prelude || "").startsWith("fig-")) {
    throw new FigdevError(`not a .fig file (no Figma document inside): ${file}`, "NOT_FIG");
  }

  const byId = new Map();
  for (const n of doc.nodes) {
    const id = nodeId(n);
    if (id) byId.set(id, n);
  }
  const kids = new Map();
  for (const [pid, list] of doc.childrenMap) {
    const sorted = [...list].sort((a, b) => {
      const pa = a.parentIndex?.position ?? "";
      const pb = b.parentIndex?.position ?? "";
      return pa < pb ? -1 : pa > pb ? 1 : 0;
    });
    kids.set(pid, sorted);
  }
  const roots = doc.nodes.filter((n) => !n.parentIndex || n.type === "DOCUMENT");
  const root = roots.find((n) => n.type === "DOCUMENT") ?? roots[0];
  if (!root) throw new FigdevError(`not a .fig file (no document node): ${file}`, "NOT_FIG");

  const parentOf = new Map();
  for (const n of doc.nodes) {
    const pid = n.parentIndex?.guid;
    if (pid) parentOf.set(nodeId(n), `${pid.sessionID}:${pid.localID}`);
  }

  return {
    file,
    doc,
    rootId: nodeId(root),
    get: (id) => byId.get(id),
    children: (id) => kids.get(id) ?? [],
    parentId: (id) => parentOf.get(id),
    idOf: (n) => nodeId(n),
    all: () => doc.nodes,
  };
}
