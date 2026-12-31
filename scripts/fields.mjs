import { parseFig, nodeId } from 'openfig-core';
import { readFileSync } from 'fs';
const doc = parseFig(new Uint8Array(readFileSync(process.argv[2])));
const rep = (k,v) => (v instanceof Uint8Array ? `<u8 ${v.length}>` : v);
for (const n of doc.nodes) { console.log('###', nodeId(n), n.type, JSON.stringify(n, rep)); }
