import { FigdevError } from "./figfile.js";
import {
  num, fmt, sizeOf, positionOf, rotationOf, paintsOf, shadowsOf, cornerRadiusOf, autoLayoutOf, textOf,
  isHidden, componentIdOf, instanceTextOverrides,
} from "./props.js";

export function resolveNode(model, id) {
  const n = model.get(id);
  if (!n || n.phase === "REMOVED") {
    const hint = id.startsWith("I")
      ? " (ids of layers inside an instance are not stored as separate nodes in a local .fig)"
      : "";
    throw new FigdevError(`node ${id} is not in the local file ${model.file}${hint}`, "NODE_NOT_FOUND");
  }
  return n;
}

function pageOf(model, id) {
  let cur = id;
  for (let i = 0; i < 1000 && cur; i++) {
    const n = model.get(cur);
    if (n && n.type === "CANVAS") return { id: cur, name: n.name };
    cur = model.parentId(cur);
  }
  return undefined;
}

function descendantsCount(model, id) {
  let c = 0;
  for (const ch of model.children(id)) c += 1 + descendantsCount(model, model.idOf(ch));
  return c;
}

function baseInfo(model, n) {
  const id = model.idOf(n);
  const o = { id, name: n.name ?? "", type: n.type };
  const pos = positionOf(n);
  const size = sizeOf(n);
  if (pos) Object.assign(o, pos);
  if (size) Object.assign(o, size);
  if (size && (size.width === null || size.height === null)) o.sizeUnknown = true;
  if (isHidden(n)) o.hidden = true;
  if (n.internalOnly) o.internalOnly = true;
  return o;
}

// ---------- tree ----------

export function tree(model, id, depth) {
  const startId = id ?? model.rootId;
  const start = resolveNode(model, startId);
  const maxDepth = depth === undefined ? Infinity : depth;
  const build = (n, d) => {
    const nid = model.idOf(n);
    const o = baseInfo(model, n);
    const kids = model.children(nid);
    o.childCount = kids.length;
    if (n.type === "INSTANCE") {
      const c = componentIdOf(n);
      if (c) o.componentId = c;
    }
    if (n.type === "TEXT" && typeof n.textData?.characters === "string") o.text = n.textData.characters;
    if (d < maxDepth && kids.length) o.children = kids.map((k) => build(k, d + 1));
    else if (kids.length) o.truncated = true;
    return o;
  };
  return build(start, 0);
}

function sizeLabel(o) {
  if (o.width === undefined) return "-";
  if (o.width === null || o.height === null) return "?x?";
  return `${fmt(o.width)}x${fmt(o.height)}`;
}

export function treeText(t) {
  const lines = [];
  const walk = (o, prefix, isLast, isRoot) => {
    const branch = isRoot ? "" : isLast ? "└─ " : "├─ ";
    let line = `${prefix}${branch}${o.id} ${o.type} "${o.name}" ${sizeLabel(o)}`;
    if (o.x !== undefined && o.type !== "CANVAS" && o.type !== "DOCUMENT") line += ` @(${fmt(o.x)},${fmt(o.y)})`;
    if (o.text !== undefined) line += ` text=${JSON.stringify(o.text.length > 40 ? o.text.slice(0, 40) + "…" : o.text)}`;
    if (o.componentId) line += ` component=${o.componentId}`;
    if (o.hidden) line += " [hidden]";
    if (o.internalOnly) line += " [internal]";
    if (o.truncated) line += ` (+${o.childCount} children)`;
    lines.push(line);
    const kids = o.children ?? [];
    const childPrefix = isRoot ? "" : prefix + (isLast ? "   " : "│  ");
    kids.forEach((k, i) => walk(k, childPrefix, i === kids.length - 1, false));
  };
  walk(t, "", true, true);
  return lines.join("\n");
}

// ---------- inspect ----------

export function inspect(model, id) {
  const n = resolveNode(model, id);
  const o = baseInfo(model, n);
  const parent = model.parentId(id);
  if (parent) {
    const p = model.get(parent);
    o.parent = { id: parent, name: p?.name ?? "", type: p?.type };
  }
  const page = pageOf(model, id);
  if (page && page.id !== id) o.page = page;
  const rot = rotationOf(n);
  if (rot !== undefined) o.rotation = rot;
  if (typeof n.opacity === "number" && n.opacity < 1) o.opacity = num(n.opacity);

  const text = textOf(n);
  if (text) o.text = text;

  const fills = paintsOf(n.fillPaints);
  if (fills) o.fills = fills;
  const strokes = paintsOf(n.strokePaints);
  if (strokes) {
    o.strokes = strokes;
    if (typeof n.strokeWeight === "number") o.strokeWeight = num(n.strokeWeight);
  }
  const shadows = shadowsOf(n.effects);
  if (shadows) o.shadows = shadows;
  const radius = cornerRadiusOf(n);
  if (radius !== undefined) o.cornerRadius = radius;
  const layout = autoLayoutOf(n);
  if (layout) o.autoLayout = layout;

  if (n.type === "INSTANCE") {
    const c = componentIdOf(n);
    if (c) {
      const comp = model.get(c);
      o.component = { id: c, name: comp?.name ?? null, inFile: Boolean(comp) };
    }
    const ov = instanceTextOverrides(n);
    if (ov) o.textOverrides = ov;
    o.note = "Instance children are not stored as separate nodes in a local .fig; see the component.";
  }
  if (Array.isArray(n.exportSettings) && n.exportSettings.length) {
    o.exportSettings = n.exportSettings.map((e) => ({ format: e.imageType, suffix: e.suffix ?? "", constraint: e.constraint }));
  }

  const kids = model.children(id);
  o.children = kids.map((k) => {
    const c = baseInfo(model, k);
    c.childCount = model.children(model.idOf(k)).length;
    if (k.type === "TEXT" && typeof k.textData?.characters === "string") c.text = k.textData.characters;
    return c;
  });
  o.descendantCount = descendantsCount(model, id);
  return o;
}

function paintLabel(p) {
  if (p.visible === false) return `${p.color ?? p.type} (hidden)`;
  if (p.color) return p.color;
  if (p.stops) return `${p.type}[${p.stops.map((s) => s.color).join(", ")}]`;
  if (p.image) return `IMAGE(${p.image})`;
  return p.type;
}

function shadowLabel(s) {
  let t = `${s.type} ${fmt(s.offset.x)} ${fmt(s.offset.y)} blur ${fmt(s.radius)}`;
  if (s.spread !== undefined) t += ` spread ${fmt(s.spread)}`;
  if (s.color) t += ` ${s.color}`;
  if (s.blendMode) t += ` ${s.blendMode.toLowerCase()}`;
  if (s.showShadowBehindNode === true) t += " behind";
  if (s.showShadowBehindNode === false) t += " not-behind";
  if (s.visible === false) t += " (hidden)";
  return t;
}

export function inspectText(o) {
  const L = [];
  L.push(`${o.id} ${o.type} "${o.name}"${o.hidden ? " [hidden]" : ""}`);
  if (o.parent) L.push(`parent: ${o.parent.id} ${o.parent.type} "${o.parent.name}"`);
  if (o.page) L.push(`page: ${o.page.id} "${o.page.name}"`);
  if (o.x !== undefined) L.push(`position: x=${fmt(o.x)} y=${fmt(o.y)} (relative to parent)`);
  if (o.width !== undefined) L.push(`size: ${fmt(o.width)} x ${fmt(o.height)}`);
  if (o.rotation !== undefined) L.push(`rotation: ${fmt(o.rotation)}°`);
  if (o.opacity !== undefined) L.push(`opacity: ${fmt(o.opacity)}`);
  if (o.text) {
    L.push(`text: ${JSON.stringify(o.text.characters)}`);
    const f = [];
    if (o.text.fontFamily) f.push(`${o.text.fontFamily}${o.text.fontStyle ? " " + o.text.fontStyle : ""}`);
    if (o.text.fontSize !== undefined) f.push(`${fmt(o.text.fontSize)}px`);
    if (o.text.lineHeight) f.push(`line-height ${o.text.lineHeight}`);
    if (o.text.letterSpacing) f.push(`letter-spacing ${o.text.letterSpacing}`);
    if (o.text.alignHorizontal) f.push(`align ${o.text.alignHorizontal.toLowerCase()}`);
    if (f.length) L.push(`font: ${f.join(", ")}`);
  }
  if (o.fills) L.push(`fills: ${o.fills.map(paintLabel).join(", ")}`);
  if (o.strokes) L.push(`strokes: ${o.strokes.map(paintLabel).join(", ")}${o.strokeWeight !== undefined ? " weight " + fmt(o.strokeWeight) : ""}`);
  if (o.shadows) L.push(`shadows: ${o.shadows.map(shadowLabel).join(", ")}`);
  if (o.cornerRadius !== undefined) {
    const r = o.cornerRadius;
    L.push(typeof r === "number" ? `corner radius: ${fmt(r)}` : `corner radius: ${fmt(r.topLeft)} ${fmt(r.topRight)} ${fmt(r.bottomRight)} ${fmt(r.bottomLeft)} (tl tr br bl)`);
  }
  if (o.autoLayout) {
    const a = o.autoLayout;
    const p = a.padding;
    let s = `auto layout: ${a.direction.toLowerCase()}, gap ${fmt(a.gap)}, padding ${fmt(p.top)} ${fmt(p.right)} ${fmt(p.bottom)} ${fmt(p.left)} (top right bottom left)`;
    if (a.wrap) s += `, wrap${a.crossGap !== undefined ? " cross-gap " + fmt(a.crossGap) : ""}`;
    if (a.primaryAlign || a.counterAlign) s += `, align ${(a.primaryAlign ?? "MIN").toLowerCase()}/${(a.counterAlign ?? "MIN").toLowerCase()}`;
    L.push(s);
  }
  if (o.component) L.push(`component: ${o.component.id}${o.component.name ? " \"" + o.component.name + "\"" : ""}${o.component.inFile ? "" : " (not in this file)"}`);
  if (o.textOverrides) L.push(`text overrides: ${o.textOverrides.map((t) => `${t.target}=${JSON.stringify(t.characters)}`).join(", ")}`);
  if (o.exportSettings) L.push(`export settings: ${o.exportSettings.map((e) => e.format + (e.suffix ? " suffix " + e.suffix : "")).join(", ")}`);
  if (o.note) L.push(`note: ${o.note}`);
  L.push(`children: ${o.children.length}${o.descendantCount !== o.children.length ? ` (${o.descendantCount} descendants)` : ""}`);
  for (const c of o.children) {
    let s = `  ${c.id} ${c.type} "${c.name}" ${sizeLabel(c)}`;
    if (c.x !== undefined) s += ` @(${fmt(c.x)},${fmt(c.y)})`;
    if (c.text !== undefined) s += ` text=${JSON.stringify(c.text)}`;
    if (c.childCount) s += ` [${c.childCount} children]`;
    if (c.hidden) s += " [hidden]";
    L.push(s);
  }
  return L.join("\n");
}

// ---------- nodes ----------

const DROP_KEYS = new Set(["derivedTextData", "fillGeometry", "strokeGeometry", "editInfo"]);

function cleanRaw(v, depth = 0) {
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "number" && !Number.isFinite(v)) return null;
  if (v instanceof Uint8Array) return `<bytes ${v.length}>`;
  if (Array.isArray(v)) return v.map((x) => cleanRaw(x, depth + 1));
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, val] of Object.entries(v)) {
      if (DROP_KEYS.has(k)) continue;
      o[k] = cleanRaw(val, depth + 1);
    }
    return o;
  }
  return v;
}

export function nodes(model, id) {
  const start = resolveNode(model, id);
  const build = (n) => {
    const nid = model.idOf(n);
    return {
      ...baseInfo(model, n),
      properties: cleanRaw(n),
      children: model.children(nid).map(build),
    };
  };
  return {
    file: model.file,
    node: build(start),
    note: "properties are the decoded .fig fields; glyph/geometry blobs, derived text data and edit info are omitted. Instance children are not stored as separate nodes.",
  };
}

// ---------- find ----------

export function find(model, query, type) {
  const q = String(query).toLowerCase();
  const wantType = type ? String(type).toUpperCase() : undefined;
  const results = [];
  const visit = (n) => {
    const id = model.idOf(n);
    if (n.phase !== "REMOVED") {
      const name = n.name ?? "";
      const chars = n.type === "TEXT" ? n.textData?.characters : undefined;
      const nameHit = name.toLowerCase().includes(q);
      const overrides = n.type === "INSTANCE" ? (instanceTextOverrides(n) ?? []).map((o) => o.characters) : [];
      const textHit =
        (typeof chars === "string" && chars.toLowerCase().includes(q)) ||
        overrides.some((c) => c.toLowerCase().includes(q));
      const typeOk = !wantType || n.type === wantType || (wantType === "COMPONENT" && n.type === "SYMBOL");
      if ((nameHit || textHit) && typeOk && n.type !== "DOCUMENT") {
        const r = baseInfo(model, n);
        r.matched = nameHit && textHit ? "name,text" : nameHit ? "name" : "text";
        if (typeof chars === "string") r.text = chars;
        else if (overrides.length) r.textOverrides = overrides;
        const page = pageOf(model, id);
        if (page) r.page = page;
        const parent = model.parentId(id);
        if (parent) r.parentId = parent;
        results.push(r);
      }
    }
    for (const k of model.children(id)) visit(k);
  };
  visit(model.get(model.rootId));
  return { query: String(query), type: wantType ?? null, count: results.length, results };
}

export function findText(f) {
  if (!f.count) return `no matches for ${JSON.stringify(f.query)}${f.type ? " of type " + f.type : ""}`;
  return f.results
    .map((r) => {
      let s = `${r.id} ${r.type} "${r.name}" ${sizeLabel(r)}`;
      if (r.text !== undefined && r.matched !== "name") s += ` text=${JSON.stringify(r.text)}`;
      if (r.textOverrides && r.matched !== "name") s += ` textOverrides=${JSON.stringify(r.textOverrides)}`;
      if (r.page) s += ` page="${r.page.name}"`;
      if (r.hidden) s += " [hidden]";
      return s;
    })
    .join("\n");
}

// ---------- export-list ----------

const VECTOR_TYPES = new Set(["VECTOR", "BOOLEAN_OPERATION", "STAR", "LINE", "REGULAR_POLYGON", "ELLIPSE"]);
const CONTAINER_TYPES = new Set(["FRAME", "GROUP", "SYMBOL", "INSTANCE", "COMPONENT", "COMPONENT_SET", "SECTION"]);

function hasImageFill(n) {
  return Array.isArray(n.fillPaints) && n.fillPaints.some((p) => p.type === "IMAGE" && p.visible !== false);
}

function subtreeAllVector(model, n) {
  const kids = model.children(model.idOf(n));
  if (!kids.length) return VECTOR_TYPES.has(n.type);
  return kids.every((k) => (VECTOR_TYPES.has(k.type) || CONTAINER_TYPES.has(k.type)) && !hasImageFill(k) && (VECTOR_TYPES.has(k.type) ? true : subtreeAllVector(model, k)));
}

function slug(name, id) {
  const s = String(name ?? "")
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return (s || "node") + "-" + id.replace(/[:;]/g, "-");
}

function scaleOf(c) {
  if (!c) return "";
  if (c.type === "CONTENT_SCALE" && typeof c.value === "number" && c.value !== 1) return `@${num(c.value)}x`;
  return "";
}

const FORMAT_EXT = { PNG: "png", SVG: "svg", JPG: "jpg", JPEG: "jpg", PDF: "pdf", WEBP: "webp" };

export function exportList(model, id) {
  const start = resolveNode(model, id);
  const items = [];
  const visit = (n, insideAsset) => {
    const nid = model.idOf(n);
    let listed = false;
    const settings = Array.isArray(n.exportSettings) ? n.exportSettings : [];
    if (settings.length) {
      for (const e of settings) {
        const format = FORMAT_EXT[e.imageType] ?? String(e.imageType ?? "png").toLowerCase();
        items.push({ id: nid, name: n.name ?? "", type: n.type, format, filename: slug(n.name, nid) + (e.suffix ?? "") + scaleOf(e.constraint) + "." + format, reason: "export settings in the design" });
      }
      listed = true;
    } else if (!insideAsset && !isHidden(n)) {
      let format;
      let reason;
      if (hasImageFill(n)) {
        format = "png";
        reason = "image fill";
      } else if (VECTOR_TYPES.has(n.type)) {
        format = "svg";
        reason = "vector";
      } else if (CONTAINER_TYPES.has(n.type) && n.type !== "SECTION" && subtreeAllVector(model, n)) {
        format = "svg";
        reason = "container of vectors only (icon-like)";
      }
      if (format) {
        items.push({ id: nid, name: n.name ?? "", type: n.type, format, filename: slug(n.name, nid) + "." + format, reason });
        listed = true;
      }
    }
    for (const k of model.children(nid)) visit(k, insideAsset || listed);
  };
  visit(start, false);
  return {
    file: model.file,
    node: model.idOf(start),
    count: items.length,
    items,
    note: "Suggestions only. figdev does not export images; export these nodes manually in Figma desktop.",
  };
}

export function exportListText(e) {
  const lines = [];
  if (!e.count) lines.push(`no export candidates under ${e.node}`);
  for (const it of e.items) lines.push(`${it.id}  ${it.format}  ${it.filename}  "${it.name}"  (${it.reason})`);
  lines.push("# suggestions only; figdev writes no image files. Export manually in Figma desktop.");
  return lines.join("\n");
}
