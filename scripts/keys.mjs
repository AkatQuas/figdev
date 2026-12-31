import { parseFig, nodeId } from 'openfig-core';
import { readFileSync } from 'fs';
const doc = parseFig(new Uint8Array(readFileSync(process.argv[2])));
const want = process.argv.slice(3);
const rep = (k,v) => (v instanceof Uint8Array ? `<u8 ${v.length}>` : v);
for (const n of doc.nodes) { if (want.length && !want.includes(nodeId(n))) continue; const o = {...n}; delete o.derivedTextData; delete o.fillGeometry; delete o.strokeGeometry; delete o.editInfo; console.log('###', nodeId(n), JSON.stringify(o, rep)); }
