import { carregarCeps, salvar } from './base';
import { bitmap } from './bitmap-ceps';
import { gerar } from './sequencial-ceps';
import { strict as assert } from 'node:assert';
import { abrirEF, abrirSeq, gerarEF, indexarSeq } from './indices-ceps';

function buscar(a: Uint16Array | Uint32Array, x: number) {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (a[m] < x) lo = m + 1;
    else hi = m;
  }
  return a[lo] === x ? lo : -1;
}

// Roaring de 32 bits somente para leitura. Os intervalos guardam início e fim inclusivos.
type Bloco = { tipo: 'lista' | 'intervalos', dados: Uint16Array } | { tipo: 'bits', dados: Uint32Array };
function bloco(a: Uint32Array): Bloco {
  const pares: number[] = [];
  for (let i = 0; i < a.length; i++) {
    const inicio = a[i] & 65535;
    while (a[i + 1] === a[i] + 1) i++;
    pares.push(inicio, a[i] & 65535);
  }
  if (pares.length * 2 + 2 < Math.min(a.length * 2, 8192))
    return { tipo: 'intervalos', dados: new Uint16Array(pares) };
  if (a.length <= 4096) return { tipo: 'lista', dados: new Uint16Array(a) };
  const dados = new Uint32Array(2048);
  for (const x of a) dados[(x & 65535) >>> 5] |= 1 << (x & 31);
  return { tipo: 'bits', dados };
}

function roaring(a: Uint32Array) {
  const chaves: number[] = [], blocos: Bloco[] = [];
  for (let i = 0; i < a.length;) {
    const inicio = i, chave = a[i] >>> 16;
    while (i < a.length && a[i] >>> 16 === chave) i++;
    chaves.push(chave);
    blocos.push(bloco(a.subarray(inicio, i)));
  }
  const indice = new Uint16Array(chaves);
  function existe(x: number) {
    const pos = buscar(indice, x >>> 16);
    if (pos < 0) return false;
    const b = blocos[pos], v = x & 65535;
    if (b.tipo === 'lista') return buscar(b.dados, v) >= 0;
    if (b.tipo === 'bits') return !!(b.dados[v >>> 5] & (1 << (v & 31)));
    let lo = 0, hi = b.dados.length / 2;
    while (lo < hi) {
      const m = (lo + hi) >>> 1;
      if (b.dados[2 * m + 1] < v) lo = m + 1;
      else hi = m;
    }
    return b.dados[2 * lo] <= v;
  }
  return { existe, blocos, bytes: indice.byteLength + blocos.reduce((s,b) => s + b.dados.byteLength, 0) };
}

const ceps = carregarCeps();
const bits = bitmap(ceps);
const base = ceps[0], fim = ceps[ceps.length - 1];
if (fim - base + 1 === ceps.length) throw Error("Sem CEPs ausentes para o benchmark");
const metodos = [
  { nome: 'Bitmap', existe: (x: number) => {
    const i = x - base;
    return i >= 0 && x <= fim && !!(bits[i >>> 3] & (1 << (i & 7)));
  }},
];
if (Bun.argv.includes('--indices')) {
  const ef = gerarEF(ceps);
  const seq = indexarSeq(gerar(ceps).dados, ceps);
  await salvar('dados/ceps.ef', ef);
  await salvar('dados/ceps.seq.idx', seq);
  metodos.push({ nome: 'Elias-Fano', existe: abrirEF(ef) }, { nome: 'Seq 256', existe: abrirSeq(seq) });
  console.log('CEPs', ceps.length, 'bytes bitmap, EF, seq indexado', bits.length, ef.length, seq.length);
} else {
  const r = roaring(ceps);
  metodos.push({ nome: 'Uint32Array', existe: (x: number) => buscar(ceps, x) >= 0 },
    { nome: 'Roaring TS', existe: r.existe });
  console.log('CEPs', ceps.length, 'bytes em vetores', bits.byteLength, ceps.byteLength, r.bytes);
  for (const tipo of ['lista','bits','intervalos']) console.log(tipo, r.blocos.filter(b => b.tipo === tipo).length);
}
let semente = 123456;
function sorteio(n: number) {
  semente = (Math.imul(semente, 1664525) + 1013904223) >>> 0;
  return Math.floor(semente / 2 ** 32 * n);
}
const n = Number(Bun.env.BENCH_CONSULTAS ?? 300_000);
if (!Number.isSafeInteger(n) || n < 2 || n % 2) throw Error("BENCH_CONSULTAS deve ser par e positivo");
const acertos = new Uint32Array(n), ausentes = new Uint32Array(n), misto = new Uint32Array(n);
for (let i = 0; i < n; i++) {
  acertos[i] = ceps[sorteio(ceps.length)];
  do { ausentes[i] = base + sorteio(fim - base + 1); } while (buscar(ceps, ausentes[i]) >= 0);
  misto[i] = i < n / 2 ? acertos[i] : ausentes[i];
  for (const m of metodos) {
    assert(m.existe(acertos[i]));
    assert(!m.existe(ausentes[i]));
  }
}
for (let i = n - 1; i > 0; i--) {
  const j = sorteio(i + 1);
  [misto[i], misto[j]] = [misto[j], misto[i]];
}
function medir(existe: (x: number) => boolean, dados: Uint32Array, esperado: number) {
  let soma = 0;
  const inicio = performance.now();
  for (let i = 0; i < dados.length; i++) if (existe(dados[i])) soma++;
  const ms = performance.now() - inicio;
  assert.equal(soma, esperado);
  return ms * 1e6 / dados.length;
}
for (const [nome, dados, esperado] of [['Acertos', acertos, n], ['Ausentes', ausentes, 0], ['Misto', misto, n / 2]] as const) {
  const tempos = metodos.map(() => [] as number[]);
  for (let rodada = 0; rodada < 12; rodada++) {
    for (let j = 0; j < 3; j++) {
      const i = (rodada + j) % 3;
      const ns = medir(metodos[i].existe, dados, esperado);
      if (rodada >= 3) tempos[i].push(ns);
    }
  }
  console.log(nome, 'mediana em ns/consulta');
  for (const [i, t] of tempos.entries()) console.log(metodos[i].nome, t.sort((a,b) => a-b)[4].toFixed(1));
}
