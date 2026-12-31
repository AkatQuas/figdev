import { parseFig, nodeId } from 'openfig-core';
import { readFileSync } from 'fs';
const doc = parseFig(new Uint8Array(readFileSync(process.argv[2])));
console.log('header', doc.header, 'meta', JSON.stringify(doc.meta), 'nodes', doc.nodes.length);
const walk = (id, d) => { for (const c of doc.childrenMap.get(id) ?? []) { console.log('  '.repeat(d) + nodeId(c) + ' ' + c.type + ' ' + JSON.stringify(c.name) + ' size=' + JSON.stringify(c.size) + ' pos=' + JSON.stringify(c.transform && [c.transform.m02, c.transform.m12]) + (c.phase ? ' phase='+c.phase : '')); walk(nodeId(c), d+1); } };
for (const n of doc.nodes) if (!n.parentIndex) { console.log('ROOT', nodeId(n), n.type, n.name); walk(nodeId(n), 1); }
