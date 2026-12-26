import { expect, test } from 'bun:test';
import { abrirEF, abrirSeq, gerarEF, indexarSeq } from './indices-ceps';
import { gerar } from './sequencial-ceps';

test('índices consultam grupos cheios e vazios, lacunas e fronteiras das progressões', () => {
  const lista = Array.from({ length: 97 }, (_, i) => 1001000 + i);
  let x = 1005000;
  for (let i = 0; i < 800; i++) lista.push(x += [1, 10, 3, 20, 8, 57, 6, 4, 5, 2][i % 10]);
  const ceps = new Uint32Array(lista);
  const ref = new Set(lista);
  for (const existe of [abrirEF(gerarEF(ceps)), abrirSeq(indexarSeq(gerar(ceps).dados, ceps))]) {
    for (let i = ceps[0] - 1; i <= x + 1; i++) {
      if (existe(i) !== ref.has(i)) throw Error('Divergência em ' + i);
    }
    expect(existe(x)).toBe(true);
  }
});
