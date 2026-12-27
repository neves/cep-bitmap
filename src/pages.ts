import { Database } from 'bun:sqlite';
import { carregarCeps } from './base';

// Bit zero corresponds to 00000-000, so decimal prefixes map directly to ranges.
const bitmap = new Uint8Array(100_000_000 / 8);
const ceps = carregarCeps();
for (const cep of ceps) bitmap[cep >>> 3] |= 1 << (cep & 7);
await Bun.write('docs/ceps.bin', Bun.gzipSync(bitmap, { level: 9 }));
console.log(ceps.length, 'CEPs');

using db = new Database(Bun.env.CEP_SQLITE!, { readonly: true });
const catalog = new Map(db.query<{ codigo_ibge: number, uf: string, municipio: string }, []>(
  'SELECT codigo_ibge, uf, municipio FROM catalogo_municipio'
).all().map(row => [row.codigo_ibge, row]));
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
function visit(prefix: string, start: number, end: number) {
  const distinct = new Set(cities.subarray(start, end));
  if (distinct.size === 1) {
    const city = catalog.get(cities[start])!;
    regions[prefix] = city.uf + ':' + city.municipio;
    return;
  }
  const states = new Set<string>();
  for (const city of distinct) {
    const state = catalog.get(city)?.uf;
    if (!state) throw Error('UF desconhecida em ' + prefix);
    states.add(state);
  }
  regions[prefix] = distinct.size + [...states].sort().join('');
  const scale = 10 ** (7 - prefix.length);
  while (start < end) {
    const child = Math.floor(ceps[start] / scale);
    let stop = start + 1;
    while (stop < end && ceps[stop] < (child + 1) * scale) stop++;
    visit(prefix + child % 10, start, stop);
    start = stop;
  }
}
visit('', 0, ceps.length);

// Preorder traversal. Each line starts with the child digits, then a space
// and the regional data. A leaf has no child digits.
const lines = Object.keys(regions).sort().map(prefix => {
  const children = Array.from('0123456789').filter(digit => regions[prefix + digit]);
  return children.join('') + ' ' + regions[prefix];
});
const data = new TextEncoder().encode(lines.join('\n'));
await Bun.write('docs/regions.bin', Bun.gzipSync(data, { level: 9 }));
