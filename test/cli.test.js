// Automated tests for the installed figdev command.
// Every CLI assertion runs the installed command (FIGDEV_BIN, default ~/.local/bin/figdev),
// and expected ids, names and sizes are taken from openfig-core's own parse of the same file,
// plus the documented metadata of figlens's first-success fixture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, statSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseFig, nodeId } from "openfig-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN = process.env.FIGDEV_BIN || path.join(ROOT, "bin", "figdev.js");
const FX = path.join(ROOT, "fixtures");
const F = {
  first: path.join(FX, "figlens-first-success.fig"),
  circle: path.join(FX, "circle.fig"),
  openfigs: path.join(FX, "OpenFigs.fig"),
  structure: path.join(FX, "fig2sketch", "structure.fig"),
  stacks: path.join(FX, "fig2sketch", "stacks_wrap.fig"),
  corners: path.join(FX, "fig2sketch", "corners.fig"),
  sections: path.join(FX, "fig2sketch", "sections.fig"),
  shadows: path.join(FX, "shadows.fig"),
};

function run(args, opts = {}) {
  const r = spawnSync(BIN, args, { encoding: "utf8", cwd: opts.cwd ?? ROOT, env: process.env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function ok(args, opts) {
  const r = run(args, opts);
  assert.equal(r.code, 0, `${BIN} ${args.join(" ")} exited ${r.code}: ${r.err}`);
  return r.out;
}
function json(args, opts) {
  return JSON.parse(ok(args, opts));
}

// Independent reference: openfig-core parse, indexed by id.
const cache = new Map();
function ref(file) {
  if (!cache.has(file)) {
    const doc = parseFig(new Uint8Array(readFileSync(file)));
    const byId = new Map(doc.nodes.map((n) => [nodeId(n), n]));
    cache.set(file, { doc, byId });
  }
  return cache.get(file);
}
const r2 = (v) => (typeof v === "number" && !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
function refKids(file, id) {
  const { doc } = ref(file);
  return [...(doc.childrenMap.get(id) ?? [])].sort((a, b) => {
    const pa = a.parentIndex?.position ?? "", pb = b.parentIndex?.position ?? "";
    return pa < pb ? -1 : pa > pb ? 1 : 0;
  });
}
function refDescendants(file, id) {
  let out = [];
  for (const k of refKids(file, id)) {
    out.push(k);
    out = out.concat(refDescendants(file, nodeId(k)));
  }
  return out;
}

test("installed command exists and is executable", () => {
  assert.ok(existsSync(BIN), `missing ${BIN}`);
  assert.match(ok(["--version"]), /^figdev \d+\.\d+\.\d+/);
});

test("--help describes every command", () => {
  const h = ok(["--help"]);
  for (const c of ["tree", "inspect", "nodes", "find", "export-list"]) assert.ok(h.includes(c), c);
  assert.ok(h.includes("--json") && h.includes("--depth") && h.includes("node-id"));
});

// ---------- node argument parsing ----------

test("node argument: 12:345, 12-345 and URLs resolve to the same node", () => {
  const a = json(["inspect", F.first, "0:2", "--json"]);
  const b = json(["inspect", F.first, "0-2", "--json"]);
  const urls = [
    "https://www.figma.com/design/AbCdEf123/My-File?node-id=0-2&t=abc-0",
    "https://www.figma.com/file/AbCdEf123/My-File?node-id=0%3A2",
    "https://www.figma.com/design/AbCdEf123/My-File?node-id=0-2",
    "https://www.figma.com/proto/AbCdEf123/My-File?node-id=0-2&scaling=min-zoom",
    "www.figma.com/design/AbCdEf123/My-File?node-id=0-2",
  ];
  assert.deepEqual(b, a);
  for (const u of urls) assert.deepEqual(json(["inspect", F.first, u, "--json"]), a, u);
  assert.equal(a.id, "0:2");
});

test("node argument: library-level parsing of edge cases", async () => {
  const { parseNodeArg } = await import(path.join(ROOT, "src", "nodeid.js"));
  assert.equal(parseNodeArg("12:345"), "12:345");
  assert.equal(parseNodeArg("12-345"), "12:345");
  assert.equal(parseNodeArg("https://www.figma.com/design/k/n?node-id=12-345"), "12:345");
  assert.equal(parseNodeArg("https://www.figma.com/design/k/n?node-id=12%3A345"), "12:345");
  assert.equal(parseNodeArg("2051-14"), "2051:14");
  assert.throws(() => parseNodeArg("https://www.figma.com/design/k/n"), /no node-id/);
  assert.throws(() => parseNodeArg("hello"), /invalid node/);
});

// ---------- tree ----------

test("tree without node lists document and pages, matching openfig-core", () => {
  const t = json(["tree", F.structure, "--json"]);
  const { byId } = ref(F.structure);
  assert.equal(t.id, "0:0");
  assert.equal(t.type, "DOCUMENT");
  const pages = refKids(F.structure, "0:0").map((p) => nodeId(p));
  assert.deepEqual(t.children.map((c) => c.id), pages);
  for (const c of t.children) assert.equal(c.name, byId.get(c.id).name);
  const text = ok(["tree", F.structure]);
  assert.match(text, /^0:0 DOCUMENT/);
  assert.match(text, /0:1 CANVAS "Page 1"/);
});

test("tree of a node: hierarchy, order and sizes match openfig-core", () => {
  for (const [file, id] of [[F.first, "0:1"], [F.structure, "1:4"], [F.stacks, "1:2"], [F.sections, "1:5"]]) {
    const t = json(["tree", file, id, "--json"]);
    const check = (o) => {
      const n = ref(file).byId.get(o.id);
      assert.ok(n, `${o.id} exists in parser output`);
      assert.equal(o.name, n.name ?? "");
      assert.equal(o.type, n.type);
      if (n.size) {
        assert.equal(o.width, r2(n.size.x), `width of ${o.id}`);
        assert.equal(o.height, r2(n.size.y), `height of ${o.id}`);
      }
      const kids = refKids(file, o.id).map((k) => nodeId(k));
      assert.deepEqual((o.children ?? []).map((c) => c.id), kids, `children of ${o.id}`);
      (o.children ?? []).forEach(check);
    };
    check(t);
  }
});

test("tree matches documented figlens first-success metadata", () => {
  // From figlens examples/first-success/README.md: screen 0:1 320x180; card 0:2 288x148 at (16,16);
  // bitmap 0:3 32x32; text 0:4 READY, 0:5 LOCAL; vector 0:6 24x24 triangle.
  const t = json(["tree", F.first, "0:1", "--json"]);
  assert.equal(t.name, "First success");
  assert.equal(t.width, 320);
  assert.equal(t.height, 180);
  const card = t.children[0];
  assert.deepEqual([card.id, card.name, card.width, card.height, card.x, card.y], ["0:2", "Card", 288, 148, 16, 16]);
  assert.deepEqual(card.children.map((c) => c.id), ["0:3", "0:4", "0:5", "0:6"]);
  assert.deepEqual([card.children[0].width, card.children[0].height], [32, 32]);
  assert.equal(card.children[1].text, "READY");
  assert.equal(card.children[2].text, "LOCAL");
  assert.deepEqual([card.children[3].type, card.children[3].width, card.children[3].height], ["VECTOR", 24, 24]);
  const text = ok(["tree", F.first, "https://www.figma.com/design/k/x?node-id=0-1"]);
  assert.match(text, /0:1 FRAME "First success" 320x180/);
  assert.match(text, /0:2 FRAME "Card" 288x148 @\(16,16\)/);
});

test("tree --depth limits levels", () => {
  const d0 = json(["tree", F.first, "0:1", "--depth", "0", "--json"]);
  assert.equal(d0.children, undefined);
  assert.equal(d0.truncated, true);
  const d1 = json(["tree", F.first, "0:1", "--depth", "1", "--json"]);
  assert.deepEqual(d1.children.map((c) => c.id), ["0:2"]);
  assert.equal(d1.children[0].children, undefined);
  assert.equal(d1.children[0].childCount, 4);
  const d2 = json(["tree", F.first, "--depth=2", "--json"]);
  // document -> page -> frame
  assert.equal(d2.children[0].children[0].id, "0:1");
  assert.equal(d2.children[0].children[0].children, undefined);
});

test("tree sibling order follows parentIndex.position, not file order", () => {
  // structure.fig stores 1:4's children out of order in childrenMap.
  const t = json(["tree", F.structure, "1:4", "--json"]);
  assert.deepEqual(t.children.map((c) => c.id), ["1:37", "1:38", "1:45", "1:34", "1:24", "1:25"]);
});

// ---------- inspect ----------

test("inspect dimensions, position, radius match openfig-core", () => {
  for (const [file, id] of [[F.first, "0:2"], [F.first, "0:4"], [F.circle, "1:2"], [F.stacks, "2:11"], [F.corners, "2051:14"], [F.structure, "1:52"]]) {
    const o = json(["inspect", file, id, "--json"]);
    const n = ref(file).byId.get(id);
    assert.equal(o.id, id);
    assert.equal(o.name, n.name);
    assert.equal(o.type, n.type);
    assert.equal(o.width, r2(n.size.x));
    assert.equal(o.height, r2(n.size.y));
    assert.equal(o.x, r2(n.transform.m02));
    assert.equal(o.y, r2(n.transform.m12));
    assert.deepEqual(o.children.map((c) => c.id), refKids(file, id).map((k) => nodeId(k)));
  }
});

test("inspect text node: characters, font and size", () => {
  const o = json(["inspect", F.first, "0-4", "--json"]);
  assert.equal(o.text.characters, "READY");
  assert.equal(o.text.fontFamily, "Figlens Blocks");
  assert.equal(o.text.fontSize, 28);
  assert.deepEqual(o.fills.map((f) => f.color), ["#1B273C"]);
  const abc = json(["inspect", F.structure, "1:42", "--json"]);
  const n = ref(F.structure).byId.get("1:42");
  assert.equal(abc.text.characters, n.textData.characters);
  assert.equal(abc.text.fontFamily, n.fontName.family);
  assert.equal(abc.text.fontSize, n.fontSize);
});

test("inspect auto layout padding and gap", () => {
  const o = json(["inspect", F.stacks, "1:2", "--json"]);
  const n = ref(F.stacks).byId.get("1:2");
  assert.equal(o.autoLayout.direction, n.stackMode);
  assert.equal(o.autoLayout.gap, n.stackSpacing);
  assert.deepEqual(o.autoLayout.padding, { top: n.stackVerticalPadding, right: n.stackPaddingRight, bottom: n.stackPaddingBottom, left: n.stackHorizontalPadding });
  assert.equal(o.autoLayout.wrap, "WRAP");
  assert.equal(o.autoLayout.crossGap, undefined);
  const v = json(["inspect", F.stacks, "2:11", "--json"]);
  assert.equal(v.autoLayout.direction, "VERTICAL");
  assert.equal(v.autoLayout.gap, 8);
  assert.equal(v.autoLayout.primaryAlign, "CENTER");
  assert.match(ok(["inspect", F.stacks, "2:11"]), /auto layout: vertical, gap 8, padding 20 20 20 20/);
});

test("inspect corner radius, including independent corners", () => {
  assert.equal(json(["inspect", F.first, "0:2", "--json"]).cornerRadius, 12);
  const c = json(["inspect", F.corners, "2051:14", "--json"]).cornerRadius;
  const n = ref(F.corners).byId.get("2051:14");
  assert.deepEqual(c, {
    topLeft: n.rectangleTopLeftCornerRadius,
    topRight: n.rectangleTopRightCornerRadius,
    bottomRight: n.rectangleBottomRightCornerRadius,
    bottomLeft: n.rectangleBottomLeftCornerRadius,
  });
  // Fixture name encodes tl:tr:bl:br = 4:8:12:16
  assert.deepEqual(c, { topLeft: 4, topRight: 8, bottomRight: 16, bottomLeft: 12 });
});

test("inspect drop shadow", () => {
  const o = json(["inspect", F.structure, "1:53", "--json"]);
  const n = ref(F.structure).byId.get("1:53");
  const e = n.effects.find((x) => x.type === "DROP_SHADOW");
  assert.equal(o.shadows.length, 1);
  assert.equal(o.shadows[0].type, "drop");
  assert.equal(o.shadows[0].offset.x, r2(e.offset.x));
  assert.equal(o.shadows[0].offset.y, r2(e.offset.y));
  assert.equal(o.shadows[0].radius, r2(e.radius));
  assert.equal(o.shadows[0].spread, r2(e.spread ?? 0));
  assert.equal(o.shadows[0].color, "#00000040");
  assert.equal(o.shadows[0].blendMode, e.blendMode);
  assert.equal(o.shadows[0].showShadowBehindNode, e.showShadowBehindNode);
  assert.equal(json(["inspect", F.structure, "1:52", "--json"]).shadows, undefined);
  assert.match(ok(["inspect", F.structure, "1:53"]), /shadows: drop 0 4 blur 4 spread 0 #00000040 normal not-behind/);
});

test("inspect inner shadow, spread, blend mode, and behind-node flag", () => {
  const o = json(["inspect", F.shadows, "1:2", "--json"]);
  const n = ref(F.shadows).byId.get("1:2");
  const e = n.effects.find((x) => x.type === "INNER_SHADOW");
  assert.equal(o.shadows.length, 1);
  assert.deepEqual(o.shadows[0], {
    type: "inner",
    color: "#00000080",
    offset: { x: 0, y: 2 },
    radius: 8,
    spread: 1,
    blendMode: "MULTIPLY",
    showShadowBehindNode: false,
  });
  assert.equal(e.spread, 1);
  assert.match(ok(["inspect", F.shadows, "1:2"]), /shadows: inner 0 2 blur 8 spread 1 #00000080 multiply not-behind/);
});

test("inspect multiple shadows, including a hidden shadow", () => {
  const o = json(["inspect", F.shadows, "1:3", "--json"]);
  const n = ref(F.shadows).byId.get("1:3");
  assert.equal(n.effects.length, 2);
  assert.equal(o.shadows.length, 2);
  assert.equal(o.shadows[0].type, "drop");
  assert.equal(o.shadows[0].spread, 4);
  assert.equal(o.shadows[0].blendMode, "NORMAL");
  assert.equal(o.shadows[0].showShadowBehindNode, true);
  assert.equal(o.shadows[1].type, "inner");
  assert.equal(o.shadows[1].visible, false);
  assert.equal(o.shadows[1].spread, 0);
  assert.equal(o.shadows[1].blendMode, "OVERLAY");
  const text = ok(["inspect", F.shadows, "1:3"]);
  assert.match(text, /shadows: drop 0 4 blur 12 spread 4 #00000040 normal behind, inner 0 1 blur 2 spread 0 #FFFFFF66 overlay not-behind \(hidden\)/);
});

test("inspect rotation and instance component", () => {
  const g = json(["inspect", F.structure, "1:52", "--json"]);
  assert.equal(g.rotation, 45);
  const i = json(["inspect", F.structure, "1:38", "--json"]);
  assert.equal(i.type, "INSTANCE");
  assert.equal(i.component.id, "1:37");
  assert.deepEqual(i.textOverrides.map((t) => t.characters), ["XYZ"]);
});

test("inspect text output is short and readable", () => {
  const s = ok(["inspect", F.first, "0:2"]);
  assert.match(s, /^0:2 FRAME "Card"/);
  assert.match(s, /size: 288 x 148/);
  assert.match(s, /position: x=16 y=16/);
  assert.match(s, /corner radius: 12/);
});

// ---------- nodes ----------

test("nodes returns subtree JSON with decoded properties", () => {
  const j = json(["nodes", F.first, "https://www.figma.com/design/k/x?node-id=0-1"]);
  assert.equal(j.node.id, "0:1");
  const ids = [];
  (function walk(n) { ids.push(n.id); n.children.forEach(walk); })(j.node);
  assert.deepEqual(ids, ["0:1", ...refDescendants(F.first, "0:1").map((n) => nodeId(n))]);
  const card = j.node.children[0];
  assert.equal(card.properties.cornerRadius, 12);
  assert.equal(card.properties.type, "FRAME");
  const text = card.children.find((c) => c.id === "0:4");
  assert.equal(text.properties.textData.characters, "READY");
  assert.equal(text.properties.derivedTextData, undefined, "glyph data omitted");
});

// ---------- find ----------

test("find by name and by text, case-insensitive, with --type", () => {
  const byName = json(["find", F.first, "card", "--json"]);
  assert.deepEqual(byName.results.map((r) => r.id), ["0:2"]);
  const byText = json(["find", F.first, "ready", "--json"]);
  assert.deepEqual(byText.results.map((r) => r.id), ["0:4"]);
  assert.equal(byText.results[0].matched, "name,text");
  const frames = json(["find", F.first, "a", "--type", "FRAME", "--json"]);
  assert.ok(frames.results.every((r) => r.type === "FRAME"));
  const texts = json(["find", F.first, "l", "--type", "TEXT", "--json"]);
  assert.deepEqual(texts.results.map((r) => r.id).sort(), ["0:5"]);
  // Compare against parser: every node whose name contains "rectangle" in stacks.
  const expect = ref(F.stacks).doc.nodes.filter((n) => (n.name ?? "").toLowerCase().includes("rectangle")).map((n) => nodeId(n)).sort();
  const got = json(["find", F.stacks, "Rectangle", "--json"]).results.map((r) => r.id).sort();
  assert.deepEqual(got, expect);
  assert.equal(expect.length, 48);
  assert.match(ok(["find", F.first, "zzz-none"]), /no matches/);
});

test("find matches text overridden inside an instance", () => {
  const r = json(["find", F.structure, "xyz", "--json"]);
  assert.deepEqual(r.results.map((x) => x.id), ["1:38"]);
});

test("find --type COMPONENT matches SYMBOL nodes", () => {
  const r = json(["find", F.structure, "Component", "--type", "COMPONENT", "--json"]);
  assert.deepEqual(r.results.map((x) => x.id), ["1:37"]);
});

// ---------- export-list ----------

test("export-list lists suggestions and writes no files", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "figdev-export-"));
  const before = readdirSync(dir);
  const e = json(["export-list", F.structure, "1:4", "--json"], { cwd: dir });
  const txt = ok(["export-list", F.first, "0-1"], { cwd: dir });
  ok(["export-list", F.openfigs, "3:111", "--json"], { cwd: dir });
  assert.deepEqual(readdirSync(dir), before, "no files written");
  assert.ok(e.count >= 1);
  for (const it of e.items) {
    assert.ok(it.id && typeof it.name === "string" && it.format && it.filename);
    assert.ok(it.filename.endsWith("." + it.format));
  }
  // logo-icon frame made only of vectors -> svg; image rectangles -> png
  const logo = e.items.find((i) => i.id === "1:25");
  assert.equal(logo.format, "svg");
  assert.ok(!e.items.some((i) => i.id.startsWith("1:2") && i.id !== "1:25" && Number(i.id.split(":")[1]) >= 26 && Number(i.id.split(":")[1]) <= 33), "vectors inside the icon are not listed separately");
  assert.equal(e.items.find((i) => i.id === "1:24").format, "png");
  assert.match(txt, /0:6\s+svg/);
  assert.match(txt, /0:3\s+png/);
});

test("export-list uses export settings stored in the design", () => {
  const e = json(["export-list", F.openfigs, "3:111", "--json"]);
  const n = ref(F.openfigs).byId.get("3:111");
  assert.equal(n.exportSettings[0].imageType, "SVG");
  assert.equal(e.items[0].id, "3:111");
  assert.equal(e.items[0].format, "svg");
  assert.equal(e.items[0].reason, "export settings in the design");
});

// ---------- errors ----------

test("errors: missing file, not a .fig, link without node-id, node not in file", () => {
  let r = run(["tree", path.join(FX, "does-not-exist.fig")]);
  assert.equal(r.code, 1);
  assert.match(r.err, /file not found/);

  const dir = mkdtempSync(path.join(tmpdir(), "figdev-bad-"));
  const txt = path.join(dir, "notes.fig");
  writeFileSync(txt, "this is not a figma file");
  r = run(["inspect", txt, "0:1"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /not a \.fig file/);

  const zip = path.join(dir, "archive.fig");
  writeFileSync(zip, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0, 0, 0]));
  r = run(["tree", zip]);
  assert.equal(r.code, 1);
  assert.match(r.err, /not a \.fig file/);

  r = run(["tree", dir]);
  assert.equal(r.code, 1);
  assert.match(r.err, /not a \.fig file/);

  r = run(["inspect", F.first, "https://www.figma.com/design/AbCdEf123/My-File"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /no node-id/);

  r = run(["tree", F.first, "https://www.figma.com/design/AbCdEf123/My-File?node-id="]);
  assert.equal(r.code, 1);
  assert.match(r.err, /no node-id/);

  r = run(["inspect", F.first, "99:99"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /node 99:99 is not in the local file/);

  r = run(["nodes", F.first, "99-99"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /not in the local file/);

  r = run(["inspect", F.first, "not-a-node"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /invalid node/);

  r = run(["inspect", F.first]);
  assert.equal(r.code, 2);
  assert.match(r.err, /missing node/);

  r = run(["frobnicate", F.first]);
  assert.equal(r.code, 2);
  assert.match(r.err, /unknown command/);

  r = run(["tree", F.first, "--depth", "x"]);
  assert.equal(r.code, 2);
});
