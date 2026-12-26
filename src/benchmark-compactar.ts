import { carregarCeps, salvar } from './base';
import { bitmap } from './bitmap-ceps';
import { gerar } from './sequencial-ceps';
import { compactar, niveis } from './zstd';

const ceps = carregarCeps();
const bits = bitmap(ceps);
await salvar('dados/ceps.bitmap', bits);
for (const nivel of niveis) await compactar('dados/ceps.bitmap', bits, nivel, 3);
const seq = gerar(ceps).dados;
await salvar('dados/ceps.seq', seq);
await compactar('dados/ceps.seq', seq, 22, 1);
