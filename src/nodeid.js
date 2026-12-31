import { FigdevError } from "./figfile.js";

const ID_RE = /^\d+:\d+$/;
// Instance sub-layer ids look like "I12:34;56:78" (possibly nested with more ";").
const INSTANCE_ID_RE = /^I\d+:\d+(;\d+:\d+)+$/;

function looksLikeUrl(s) {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(www\.)?figma\.com\//i.test(s) || s.includes("node-id=");
}

function normalizeId(raw) {
  let s = raw.trim();
  // "12-345" -> "12:345"; keep "I" prefix and ";" separators of instance ids.
  s = s.replace(/(\d)-(\d)/g, "$1:$2");
  return s;
}

/**
 * Parse a node argument: "12:345", "12-345", or a Figma URL containing node-id.
 * Returns the normalized id "12:345".
 */
export function parseNodeArg(arg) {
  if (arg === undefined || arg === null || String(arg).trim() === "") {
    throw new FigdevError("missing node: pass a node id like 12:345 or a Figma link with node-id", "USAGE");
  }
  const s = String(arg).trim();
  if (looksLikeUrl(s)) {
    let url;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : "https://" + s);
    } catch {
      throw new FigdevError(`invalid Figma link: ${s}`, "BAD_URL");
    }
    let value = url.searchParams.get("node-id");
    if (value === null) {
      // Some links carry node-id in the fragment.
      const m = /[#&?]node-id=([^&]+)/.exec(url.hash || "");
      if (m) value = decodeURIComponent(m[1]);
    }
    if (value === null || value.trim() === "") {
      throw new FigdevError(`the link has no node-id: ${s} (use Figma's "Copy link to selection", or pass the node id directly)`, "NO_NODE_ID");
    }
    const ids = value.split(",").map((v) => v.trim()).filter(Boolean);
    if (ids.length > 1) {
      throw new FigdevError(`the link contains several node ids (${ids.join(", ")}); pass one node`, "MULTI_NODE_ID");
    }
    const id = normalizeId(ids[0]);
    if (!ID_RE.test(id) && !INSTANCE_ID_RE.test(id)) {
      throw new FigdevError(`the link has an unreadable node-id "${value}"`, "BAD_NODE_ID");
    }
    return id;
  }
  const id = normalizeId(s);
  if (!ID_RE.test(id) && !INSTANCE_ID_RE.test(id)) {
    throw new FigdevError(`invalid node "${s}": expected 12:345, 12-345, or a Figma link with node-id`, "BAD_NODE_ID");
  }
  return id;
}

export function isInstanceSubId(id) {
  return INSTANCE_ID_RE.test(id);
}
