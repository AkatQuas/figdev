# figdev

`figdev` is a local command-line reader for a Figma `.fig` file. A coding agent uses it to compare a design's structure and dimensions while implementing UI.

It reads a file that you already saved from Figma desktop with **File > Save local copy**. It does not contact Figma, does not use the Figma API or Figma MCP, and does not export or render images.

## Intended use

`figdev` is only for learning and communication.

It is a local study aid for understanding a design you can already open and save yourself. It is not intended to break, interfere with, or damage Figma software, and it is not intended to bypass Figma accounts, seats, or access controls. Use it only with design files you are allowed to read.

The tool is read-only. It does not write back to Figma, and it does not download designs from a link. A copied Figma link is used only to read the file key's node id, so the matching node can be found in the local `.fig`.

## Suitable workflow

This workflow fits day-to-day UI development, when a person selects a node in Figma, copies the link, and gives that link to a coding agent.

1. In Figma desktop, save a local copy of the design (**File > Save local copy**) and put the `.fig` in the project.
2. Select the frame or node, use **Copy as link**, and give the link to the agent.
3. The agent runs `figdev` against the local file and reads structure and dimensions: hierarchy, position, size, text, color, and layout.
4. If the agent needs the overall visual, it does not render one. It tells you the node id, name, format, and filename. You export that frame yourself in Figma desktop and give the image to the agent.
5. The agent walks the tree node by node and implements each part from the node data, using the overall preview when you provided one.
6. If an icon, image, or other cutout is needed, the agent runs `export-list` and gives you the node id, name, format, and filename. You export those assets yourself in Figma desktop.
7. The agent compares the implementation with the node data and, when available, with the preview and exported assets.

`figdev` is useful when you want repeated local reads of structure and dimensions. It is not a replacement for Figma's own canvas, and it does not produce a pixel-perfect preview.

The `.fig` file is a snapshot. If the design changes, save a newer local copy.

A `.fig` may contain `thumbnail.png` and image fills. The thumbnail is a small overview of the whole file, not a full preview of one frame. Image fills are source assets, not the composed screen.

## Install

Requires Node.js 18 or newer.

Install the command from npm:

```sh
npm install -g @akatquas/figdev
```

Or run it without a global install:

```sh
npx @akatquas/figdev --help
```

Install the agent skill from GitHub:

```sh
npx skills add AkatQuas/figdev --skill figdev -g
```

`-g` installs the skill for your user account, including `~/.agents/skills/figdev` when that directory is used. Omit `-g` to install it into the current project.

The skill and the command are separate. The skill tells an agent when and how to call `figdev`. The npm package provides the `figdev` command.

## Commands

```text
figdev tree <file.fig> [node|url] [--depth N] [--json]
figdev inspect <file.fig> <node|url> [--json]
figdev nodes <file.fig> <node|url>
figdev find <file.fig> <query> [--type FRAME] [--json]
figdev export-list <file.fig> <node|url> [--json]
```

A node argument can be `12:345`, `12-345`, or a Figma link containing `node-id`, for example `https://www.figma.com/design/<key>/<name>?node-id=12-345`.

- `tree` shows the hierarchy with each node's size. Without a node, it shows the document and its pages.
- `inspect` shows one node: id, name, type, position, width, height, text, font, colors, shadows, corner radius, auto layout, and a summary of its children.
- `nodes` prints the subtree as JSON, including decoded `.fig` properties.
- `find` searches nodes by name or text.
- `export-list` lists suggested manual exports: node id, name, format, and filename. It never writes image files.

The default output is short text. Add `--json` when an agent should read the result.

Exit codes: `0` on success, `1` for a missing file, a file that is not a `.fig`, a link without `node-id`, or a node that is not in the file, and `2` for a usage error.

## Known limits

- Child layers of a component instance are not stored as separate nodes in a `.fig`. `inspect` on an instance shows its component id and text overrides. Inspect the component for the inner structure.
- Some nodes store a missing size. `figdev` shows `?` in text, and `null` with `sizeUnknown: true` in JSON.
- Corner radii stored inside vector shapes are not read. Those nodes show their single overall corner radius.
- Colors tied to design variables are not resolved. The stored color is shown.
- The hidden internal page is listed and marked `[internal]`.
- `figdev` does not render a complete visual of a frame.

## Development

```sh
npm install
npm test
```

The parser is [openfig-core](https://github.com/OpenFig-org/openfig-core) (MIT). The command style follows [figlens](https://github.com/runkids/figlens).

## License

MIT
