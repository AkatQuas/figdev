import { loadFig, FigdevError } from "./figfile.js";
import { parseNodeArg } from "./nodeid.js";
import {
  tree, treeText, inspect, inspectText, nodes, find, findText, exportList, exportListText,
} from "./commands.js";

export const VERSION = "0.1.0";

export const HELP = `figdev ${VERSION} - read a local Figma .fig copy (File > Save local copy) by node id or Figma link.

Usage:
  figdev tree <file.fig> [node|url] [--depth N] [--json]
  figdev inspect <file.fig> <node|url> [--json]
  figdev nodes <file.fig> <node|url>
  figdev find <file.fig> <query> [--type FRAME] [--json]
  figdev export-list <file.fig> <node|url> [--json]

Commands:
  tree         Show the layer hierarchy with each node's size. Without a node, shows the document and its pages.
  inspect      Show one node: id, name, type, position, width, height, text, font, fills, strokes,
               shadows, corner radius, auto layout, and a summary of its children.
  nodes        Print the subtree as JSON, including the decoded .fig properties of each node.
  find         Search nodes by name or text (case-insensitive substring). --type limits the node type.
  export-list  List suggested manual exports (node id, name, format, filename). Never writes image files.

Node arguments:
  12:345, 12-345, or a Figma link containing node-id, e.g.
  "https://www.figma.com/design/<key>/<name>?node-id=12-345"

Options:
  --json       JSON output (nodes always prints JSON)
  --depth N    tree: limit to N levels below the starting node (0 = only that node)
  --type TYPE  find: only this node type, e.g. FRAME, TEXT, INSTANCE, COMPONENT (SYMBOL)
  -h, --help   Show this help
  -v, --version

figdev only reads local files. It does not contact Figma, does not use the Figma API or MCP,
and does not export or render images.

Exit codes: 0 ok, 1 error (missing file, not a .fig, link without node-id, node not in file), 2 usage error.
`;

function parseArgs(argv) {
  const positional = [];
  const opts = { json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (a === "--json") opts.json = true;
    else if (a === "--depth" || a.startsWith("--depth=")) {
      const v = a === "--depth" ? argv[++i] : a.slice("--depth=".length);
      if (v === undefined || !/^\d+$/.test(v)) throw new FigdevError(`--depth needs a non-negative integer, got ${v === undefined ? "nothing" : JSON.stringify(v)}`, "USAGE");
      opts.depth = Number(v);
    } else if (a === "--type" || a.startsWith("--type=")) {
      const v = a === "--type" ? argv[++i] : a.slice("--type=".length);
      if (!v) throw new FigdevError("--type needs a node type, e.g. FRAME", "USAGE");
      opts.type = v;
    } else if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "-v" || a === "--version") opts.version = true;
    else if (a.startsWith("-") && a !== "-") throw new FigdevError(`unknown option ${a}`, "USAGE");
    else positional.push(a);
  }
  return { positional, opts };
}

const COMMANDS = new Set(["tree", "inspect", "nodes", "find", "export-list"]);

function usage(msg) {
  const e = new FigdevError(msg, "USAGE");
  return e;
}

export async function main(argv) {
  const out = (s) => process.stdout.write(s.endsWith("\n") ? s : s + "\n");
  try {
    const { positional, opts } = parseArgs(argv);
    if (opts.version) {
      out(`figdev ${VERSION}`);
      return 0;
    }
    const [cmd, ...rest] = positional;
    if (opts.help || !cmd) {
      out(HELP);
      return cmd || opts.help ? 0 : 2;
    }
    if (cmd === "help") {
      out(HELP);
      return 0;
    }
    if (!COMMANDS.has(cmd)) throw usage(`unknown command "${cmd}". Run figdev --help.`);
    const [file, arg, extra] = rest;
    if (!file) throw usage(`${cmd}: missing <file.fig>. Run figdev --help.`);
    if (extra !== undefined) throw usage(`${cmd}: unexpected argument "${extra}". Quote arguments that contain spaces.`);
    if (opts.depth !== undefined && cmd !== "tree") throw usage(`--depth is only valid for tree`);
    if (opts.type !== undefined && cmd !== "find") throw usage(`--type is only valid for find`);

    let nodeId;
    if (cmd === "find") {
      if (arg === undefined) throw usage("find: missing <query>");
    } else if (cmd === "tree") {
      if (arg !== undefined) nodeId = parseNodeArg(arg);
    } else {
      nodeId = parseNodeArg(arg);
    }

    const model = loadFig(file);
    const json = (v) => out(JSON.stringify(v, null, 2));

    switch (cmd) {
      case "tree": {
        const t = tree(model, nodeId, opts.depth);
        opts.json ? json(t) : out(treeText(t));
        break;
      }
      case "inspect": {
        const o = inspect(model, nodeId);
        opts.json ? json(o) : out(inspectText(o));
        break;
      }
      case "nodes":
        json(nodes(model, nodeId));
        break;
      case "find": {
        const f = find(model, arg, opts.type);
        opts.json ? json(f) : out(findText(f));
        break;
      }
      case "export-list": {
        const e = exportList(model, nodeId);
        opts.json ? json(e) : out(exportListText(e));
        break;
      }
    }
    return 0;
  } catch (err) {
    if (err instanceof FigdevError) {
      process.stderr.write(`figdev: ${err.message}\n`);
      return err.code === "USAGE" ? 2 : 1;
    }
    throw err;
  }
}
