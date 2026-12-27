import { carregarCeps } from './base';

// Bit zero corresponds to 00000-000, so decimal prefixes map directly to ranges.
const bitmap = new Uint8Array(100_000_000 / 8);
const ceps = carregarCeps();
for (const cep of ceps) bitmap[cep >>> 3] |= 1 << (cep & 7);
await Bun.write('docs/ceps.bin', Bun.gzipSync(bitmap, { level: 9 }));
console.log(ceps.length, 'CEPs');
