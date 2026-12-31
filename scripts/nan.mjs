import { parseFig, nodeId } from "openfig-core";
import { readFileSync } from "fs";
const d = parseFig(new Uint8Array(readFileSync(process.argv[2])));
let nan = 0; const samples = [];
const scan = (v, p, n) => {
  if (typeof v === "number" && !Number.isFinite(v)) { nan++; if (samples.length < 10) samples.push([nodeId(n), n.type, n.name, p, String(v)]); return; }
  if (v instanceof Uint8Array || !v || typeof v !== "object") return;
  for (const [k, x] of Object.entries(v)) scan(x, p + "." + k, n);
};
for (const n of d.nodes) scan(n, "", n);
console.log(nan, JSON.stringify(samples, null, 1));
