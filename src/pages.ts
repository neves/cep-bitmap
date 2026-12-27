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
const regions: Record<string, { states: string[], cities?: number }> = {};
for (const length of [1, 2, 3]) {
  const rows = db.query<{ prefix: string, codes: string, cities: number }, []>(`
    SELECT substr(printf('%08d', cep), 1, ${length}) AS prefix,
           group_concat(DISTINCT codigo_ibge / 100000) AS codes,
           count(DISTINCT codigo_ibge) AS cities
    FROM endereco GROUP BY prefix ORDER BY prefix
  `).all();
  for (const { prefix, codes, cities } of rows) {
    const states = codes.split(',').map(code => uf[Number(code)]).sort();
    if (states.some(state => !state)) throw Error('UF desconhecida em ' + prefix);
    if (length === 3 && states.join() === regions[prefix.slice(0, 2)].states.join()) continue;
    regions[prefix] = { states, cities: length <= 2 ? cities : undefined };
  }
}
const { totalCities } = db.query<{ totalCities: number }, []>(
  'SELECT count(DISTINCT codigo_ibge) AS totalCities FROM endereco'
).get()!;
const entries = Object.entries(regions).sort().map(([prefix, region]) =>
  `  "${prefix}": ${JSON.stringify(region)},`
);
await Bun.write('docs/regions.js', [
  '// Gerado por src/pages.ts',
  `export const totalCities = ${totalCities};`,
  'export const regions = {', ...entries, '};', '',
].join('\n'));
