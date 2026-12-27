import { Database } from 'bun:sqlite';
import { carregarCeps } from './base';

// Bit zero corresponds to 00000-000, so decimal prefixes map directly to ranges.
const bitmap = new Uint8Array(100_000_000 / 8);
const ceps = carregarCeps();
for (const cep of ceps) bitmap[cep >>> 3] |= 1 << (cep & 7);
await Bun.write('docs/ceps.bin', Bun.gzipSync(bitmap, { level: 9 }));
console.log(ceps.length, 'CEPs');

const uf: Record<number, string> = {
  11:'RO', 12:'AC', 13:'AM', 14:'RR', 15:'PA', 16:'AP', 17:'TO',
  21:'MA', 22:'PI', 23:'CE', 24:'RN', 25:'PB', 26:'PE', 27:'AL', 28:'SE', 29:'BA',
  31:'MG', 32:'ES', 33:'RJ', 35:'SP', 41:'PR', 42:'SC', 43:'RS',
  50:'MS', 51:'MT', 52:'GO', 53:'DF',
};
using db = new Database(Bun.env.CEP_SQLITE!, { readonly: true });
const cities = new Uint32Array(ceps.length);
let index = 0;
for (const row of db.query<{ cep: number, codigo_ibge: number }, []>(
  'SELECT cep, codigo_ibge FROM endereco ORDER BY cep'
).iterate()) {
  if (ceps[index] !== row.cep) throw Error('Base de CEPs alterada');
  cities[index++] = row.codigo_ibge;
}
if (index !== ceps.length) throw Error('Base de CEPs alterada');

// A single municipality implies the same UF and count for every descendant.
// For multi-city prefixes store the count followed by the sorted UF codes.
const regions: Record<string, string> = {};
function visit(prefix: string, start: number, end: number, parentStates = 0) {
  const distinct = new Set(cities.subarray(start, end));
  const states = new Set<string>();
  for (const city of distinct) {
    const state = uf[Math.floor(city / 100000)];
    if (!state) throw Error('UF desconhecida em ' + prefix);
    states.add(state);
  }
  if (distinct.size === 1 && parentStates === 1) return;
  regions[prefix] = distinct.size + [...states].sort().join('');
  if (distinct.size === 1) return;
  const scale = 10 ** (7 - prefix.length);
  while (start < end) {
    const child = Math.floor(ceps[start] / scale);
    let stop = start + 1;
    while (stop < end && ceps[stop] < (child + 1) * scale) stop++;
    visit(prefix + child % 10, start, stop, states.size);
    start = stop;
  }
}
visit('', 0, ceps.length);
await Bun.write('docs/regions.js', '// Gerado por src/pages.ts\nexport const regions = ' +
  JSON.stringify(regions, null, 1) + ';\n');
