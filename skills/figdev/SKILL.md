---
name: figdev
description: Read a local Figma .fig copy with the figdev command, then implement a screen by comparing structure, dimensions, and a user-exported overall preview. Use when the user gives a Figma link, mentions a local .fig file, or asks to build, check, or compare UI against a design.
---

# figdev

`figdev` reads a local `.fig` file saved from Figma desktop (**File > Save local copy**) and prints node structure and dimensions. It does not render a picture. The file is a snapshot: if the design changed, a newer local copy is needed.

A `.fig` may contain `thumbnail.png` and image fills. The thumbnail is a small overview of the whole file, not a full preview of one frame. Image fills are source assets, not the composed screen. Do not treat either as the overall visual.

## Intended use

`figdev` is only for learning and communication. It reads a local `.fig` that the user already saved. It is not intended to break, interfere with, or damage Figma software, and it is not intended to bypass Figma accounts, seats, or access controls. Use it only with design files the user is allowed to read.

## Workflow

Follow these steps in order when implementing or checking a design.

### 1. Find the local design

Find the local `.fig` in the project (for example `rg --files -g '*.fig'` or look in a `design/` folder). If there is none, ask the user to save one with **File > Save local copy**. Do not download from Figma.

If `figdev` is not on PATH, report that instead of falling back to another Figma tool.

### 2. Locate the target frame

Pass the user's link or node id straight to the command. A node may be `12:345`, `12-345`, or a Figma link containing `node-id`.

- `figdev tree <file.fig>` lists pages and top-level frames.
- `figdev inspect <file.fig> "<link>" --json` identifies the selected node: id, name, type, position, width and height.
- `figdev find <file.fig> "<name or text>" [--type FRAME] --json` when you only have a name.

If the link has no `node-id`, or the node is not in the local file, stop and say so. The local copy may be older than the link.

### 3. Read the structure

- `figdev tree <file.fig> "<link>" --depth 3` for the hierarchy with sizes. Increase depth when a section is still collapsed.
- `figdev nodes <file.fig> "<link>"` only when inspect is not detailed enough.

Note the frame size, child order, and which children are hidden. Positions are relative to the parent node.

### 4. Get the overall visual

`figdev` cannot produce a complete visual of a frame. If you need to see the composed look, ask the user to export that frame in Figma desktop and give you the image.

Tell them:

- node id
- node name
- format, usually `png` for a whole frame
- filename, for example `<name>-<node-id>.png`

Wait for the user to export it. Do not export it yourself, and do not use `thumbnail.png` from the `.fig` as a substitute.

If the user already provided the overall preview, use that file. Compare it with the tree: the preview shows the composed appearance, and `figdev` gives the exact structure and dimensions.

### 5. Implement node by node

Walk the tree from the target frame downward. For each node that affects the implementation, run `figdev inspect <file.fig> <node-id> --json` and decide what it is:

- Frame, group, or section: a layout container. Use its size, child positions, and auto layout (direction, gap, padding, alignment).
- Text: use the characters, font, size, color, and alignment.
- Rectangle, ellipse, or similar shape: use size, fill, stroke, and corner radius.
- Vector, boolean operation, or a frame made only of vectors: usually an icon. Do not redraw it from guesses if the asset matters.
- Image fill: a picture asset, not something to recreate from node data alone.
- Component instance: the instance does not store its child layers as separate nodes. Inspect the component (`component.id`) for the inner structure, and apply any text overrides shown on the instance.

Implement from these node values. Use the overall preview, when you have it, to check spacing, overlap, and appearance that the node fields do not fully describe.

Hidden nodes stay hidden unless the design shows otherwise.

If `inspect --json` includes `shadows`, apply them on that node. A shadow can appear on a frame, shape, text, or other node.

- `type` is `drop` or `inner`.
- Use `offset.x`, `offset.y`, `radius` (blur), `spread`, and `color`.
- Use `blendMode` when it is present.
- `showShadowBehindNode: true` means the shadow is drawn behind the node. `false` means it is not.
- If a shadow has `visible: false`, do not implement it.
- Keep the order of multiple shadows.

### 6. Request cutouts only when needed

Do not export cutouts or images yourself.

When an icon, image, or other asset is needed, run:

```text
figdev export-list <file.fig> "<link>" --json
```

Give the user each item's node id, name, format, and filename, and say where it should be placed. Wait for them to export it manually in Figma desktop.

### 7. Check the result

Compare the implementation with:

- `figdev` structure and dimensions for the frame and its nodes
- the overall preview, if the user provided one
- the exported assets, if the user provided them

Fix mismatches in size, position, text, and order. If the visual and the node data disagree, trust the node data for dimensions and report the difference.

## Rules

- Do not call Figma MCP, the Figma API, or download the design from a link.
- Do not export the overall preview, cutouts, or images yourself.
- A non-zero exit means an error. Read stderr: file missing, not a .fig, link without node-id, or node not in the local file.
