import { carregarCeps, salvar } from './base';

export function bitmap(ceps: Uint32Array) {
  const base = ceps[0];
  const dados = new Uint8Array(Math.ceil((ceps[ceps.length - 1] - base + 1) / 8));
  for (const cep of ceps) {
    const bit = cep - base;
    dados[bit >>> 3] |= 1 << (bit & 7);
  }
  return dados;
}

if (import.meta.main) {
  const ceps = carregarCeps();
  const dados = bitmap(ceps);
  await salvar('dados/ceps.bitmap', dados);
  console.log({ primeiro: ceps[0], ultimo: ceps.at(-1), total: ceps.length, bytes: dados.length });
}
