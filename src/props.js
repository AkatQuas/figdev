import { nodeId } from "openfig-core";

export function num(v) {
  if (typeof v !== "number") return v;
  if (!Number.isFinite(v)) return null;
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

export function fmt(v) {
  if (typeof v !== "number") return v === null || v === undefined ? "?" : String(v);
  return String(num(v));
}

function hex2(x) {
  return Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0").toUpperCase();
}

export function colorToHex(c, paintOpacity) {
  if (!c) return undefined;
  let a = typeof c.a === "number" ? c.a : 1;
  if (typeof paintOpacity === "number") a *= paintOpacity;
  const base = "#" + hex2(c.r ?? 0) + hex2(c.g ?? 0) + hex2(c.b ?? 0);
  return a < 0.999 ? base + hex2(a) : base;
}

export function sizeOf(n) {
  if (!n.size) return undefined;
  return { width: num(n.size.x), height: num(n.size.y) };
}

export function positionOf(n) {
  const t = n.transform;
  if (!t) return undefined;
  return { x: num(t.m02 ?? 0), y: num(t.m12 ?? 0) };
}

export function rotationOf(n) {
  const t = n.transform;
  if (!t) return undefined;
  const deg = (Math.atan2(t.m10 ?? 0, t.m00 ?? 1) * 180) / Math.PI;
  const r = num(deg);
  return Math.abs(r) < 0.005 ? undefined : r;
}

function paintInfo(p) {
  const out = { type: p.type };
  if (p.type === "SOLID") out.color = colorToHex(p.color, p.opacity);
  else if (Array.isArray(p.stops)) {
    out.stops = p.stops.map((s) => ({ position: num(s.position), color: colorToHex(s.color) }));
    if (typeof p.opacity === "number" && p.opacity < 1) out.opacity = num(p.opacity);
  } else if (p.type === "IMAGE") {
    const h = p.image?.hash;
    if (h) out.image = typeof h === "string" ? h : Buffer.from(h).toString("hex");
    if (p.imageScaleMode) out.scaleMode = p.imageScaleMode;
  }
  if (p.visible === false) out.visible = false;
  if (typeof p.opacity === "number" && p.opacity < 1 && p.type !== "SOLID" && !out.opacity) out.opacity = num(p.opacity);
  return out;
}

export function paintsOf(list) {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  return list.map(paintInfo);
}

const SHADOW_TYPES = new Set(["DROP_SHADOW", "INNER_SHADOW"]);

export function shadowsOf(list) {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  const out = [];
  for (const e of list) {
    if (!SHADOW_TYPES.has(e.type)) continue;
    const s = {
      type: e.type === "INNER_SHADOW" ? "inner" : "drop",
      color: colorToHex(e.color),
      offset: { x: num(e.offset?.x ?? 0), y: num(e.offset?.y ?? 0) },
      radius: num(e.radius ?? 0),
    };
    if (typeof e.spread === "number") s.spread = num(e.spread);
    if (typeof e.blendMode === "string" && e.blendMode) s.blendMode = e.blendMode;
    if (typeof e.showShadowBehindNode === "boolean") s.showShadowBehindNode = e.showShadowBehindNode;
    if (e.visible === false) s.visible = false;
    out.push(s);
  }
  return out.length ? out : undefined;
}

export function cornerRadiusOf(n) {
  const keys = ["rectangleTopLeftCornerRadius", "rectangleTopRightCornerRadius", "rectangleBottomRightCornerRadius", "rectangleBottomLeftCornerRadius"];
  if (n.rectangleCornerRadiiIndependent && keys.every((k) => typeof n[k] === "number")) {
    const [tl, tr, br, bl] = keys.map((k) => num(n[k]));
    if (tl === tr && tr === br && br === bl) return tl;
    return { topLeft: tl, topRight: tr, bottomRight: br, bottomLeft: bl };
  }
  if (typeof n.cornerRadius === "number" && n.cornerRadius !== 0) return num(n.cornerRadius);
  if (typeof n.cornerRadius === "number" && ["FRAME", "ROUNDED_RECTANGLE", "SYMBOL", "INSTANCE", "COMPONENT", "RECTANGLE"].includes(n.type)) return 0;
  return undefined;
}

export function autoLayoutOf(n) {
  const mode = n.stackMode;
  if (!mode || mode === "NONE") return undefined;
  const left = n.stackHorizontalPadding ?? 0;
  const top = n.stackVerticalPadding ?? 0;
  const out = {
    direction: mode,
    gap: num(n.stackSpacing ?? 0),
    padding: {
      top: num(top),
      right: num(n.stackPaddingRight ?? left),
      bottom: num(n.stackPaddingBottom ?? top),
      left: num(left),
    },
  };
  if (n.stackWrap && n.stackWrap !== "NO_WRAP") {
    out.wrap = n.stackWrap;
    if (Number.isFinite(n.stackCounterSpacing)) out.crossGap = num(n.stackCounterSpacing);
  }
  if (n.stackPrimaryAlignItems) out.primaryAlign = n.stackPrimaryAlignItems;
  if (n.stackCounterAlignItems) out.counterAlign = n.stackCounterAlignItems;
  if (n.stackPrimarySizing) out.primarySizing = n.stackPrimarySizing;
  if (n.stackCounterSizing) out.counterSizing = n.stackCounterSizing;
  return out;
}

export function textOf(n) {
  if (n.type !== "TEXT") return undefined;
  const out = { characters: n.textData?.characters ?? "" };
  if (n.fontName) {
    out.fontFamily = n.fontName.family;
    if (n.fontName.style) out.fontStyle = n.fontName.style;
  }
  if (typeof n.fontSize === "number") out.fontSize = num(n.fontSize);
  if (n.lineHeight && typeof n.lineHeight.value === "number") {
    out.lineHeight = n.lineHeight.units === "PERCENT" && Math.abs(n.lineHeight.value - 100) < 1e-6 ? "auto" : `${num(n.lineHeight.value)}${n.lineHeight.units === "PERCENT" ? "%" : n.lineHeight.units === "RAW" ? "x" : "px"}`;
  }
  if (n.letterSpacing && typeof n.letterSpacing.value === "number" && n.letterSpacing.value !== 0) {
    out.letterSpacing = `${num(n.letterSpacing.value)}${n.letterSpacing.units === "PERCENT" ? "%" : "px"}`;
  }
  if (n.textAlignHorizontal) out.alignHorizontal = n.textAlignHorizontal;
  if (n.textAlignVertical) out.alignVertical = n.textAlignVertical;
  return out;
}

export function isHidden(n) {
  return n.visible === false;
}

export function componentIdOf(n) {
  const g = n.symbolData?.symbolID;
  return g ? `${g.sessionID}:${g.localID}` : undefined;
}

/** Text overrides stored on an instance (instance children are not separate nodes in the file). */
export function instanceTextOverrides(n) {
  const list = n.symbolData?.symbolOverrides;
  if (!Array.isArray(list)) return undefined;
  const out = [];
  for (const o of list) {
    const chars = o.textData?.characters;
    if (typeof chars === "string") {
      const guids = o.guidPath?.guids ?? [];
      out.push({ target: guids.map((g) => `${g.sessionID}:${g.localID}`).join(";"), characters: chars });
    }
  }
  return out.length ? out : undefined;
}

export { nodeId };
