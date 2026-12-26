import { lerCeps, passos, prefixos } from './sequencial-ceps';

// Elias-Fano para CEPs. Cada grupo de 32 valores tem um zero delimitador
// seguido de um bit 1 por CEP. Cada 64º delimitador tem posição explícita.
const salto = 64;
function layout(base: number, fim: number, n: number) {
  const grupos = ((fim - base) >>> 5) + 1;
  const amostras = Math.ceil(grupos / salto);
  const altos = Math.ceil((grupos + n + 1) / 32) + 1;
  const baixos = (3 + amostras + altos) * 4;
  return { amostras, altos, baixos, tamanho: baixos + Math.ceil(n * 5 / 8) + 1 };
}

export function gerarEF(ceps: Uint32Array) {
  const base = ceps[0], fim = ceps[ceps.length - 1], n = ceps.length;
  const { amostras, altos, baixos, tamanho } = layout(base, fim, n);
  const dados = new Uint8Array(tamanho);
  new Uint32Array(dados.buffer, 0, 3).set([base, fim, n]);
  const indice = new Uint32Array(dados.buffer, 12, amostras);
  const bits = new Uint32Array(dados.buffer, 12 + amostras * 4, altos);
  let proxima = 0;
  for (let i = 0; i < n; i++) {
    const x = ceps[i] - base, grupo = x >>> 5;
    while (proxima * salto <= grupo) {
      indice[proxima] = proxima * salto + i;
      proxima++;
    }
    const pos = grupo + 1 + i;
    bits[pos >>> 5] |= 1 << (pos & 31);
    const byte = baixos + ((i * 5) >>> 3), v = (x & 31) << ((i * 5) & 7);
    dados[byte] |= v;
    dados[byte + 1] |= v >>> 8;
  }
  return dados;
}

function contar(x: number) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

export function abrirEF(dados: Uint8Array) {
  const [base, fim, n] = new Uint32Array(dados.buffer, dados.byteOffset, 3);
  const { amostras, altos, baixos } = layout(base, fim, n);
  const indice = new Uint32Array(dados.buffer, dados.byteOffset + 12, amostras);
  const bits = new Uint32Array(dados.buffer, dados.byteOffset + 12 + amostras * 4, altos);
  return (cep: number) => {
    if (cep < base || cep > fim) return false;
    const x = cep - base, grupo = x >>> 5, pos = indice[grupo >>> 6];
    let k = grupo & 63, palavra = pos >>> 5;
    let zeros = ~bits[palavra] & (-1 << (pos & 31));
    for (;;) {
      const qtd = contar(zeros);
      if (k < qtd) break;
      k -= qtd;
      zeros = ~bits[++palavra];
    }
    while (k-- > 0) zeros &= zeros - 1;
    const inicio = palavra * 32 + 32 - Math.clz32(zeros & -zeros);
    const deslocamento = inicio & 31, j = inicio >>> 5;
    let mascara = bits[j] >>> deslocamento;
    if (deslocamento) mascara |= bits[j + 1] << (32 - deslocamento);
    const quantidade = (mascara | 0) === -1 ? 32 : 31 - Math.clz32(~mascara & (mascara + 1));
    const primeiro = inicio - grupo - 1;
    for (let i = primeiro; i < primeiro + quantidade; i++) {
      const p = baixos + ((i * 5) >>> 3);
      const v = ((dados[p] | (dados[p + 1] << 8)) >>> ((i * 5) & 7)) & 31;
      if (v >= (x & 31)) return v === (x & 31);
    }
    return false;
  };
}

export function indexarSeq(seq: Uint8Array, ceps: Uint32Array) {
  const tabela: number[] = [];
  let registros = 0, i = 0;
  for (const cep of lerCeps(seq, (anterior, bit) => {
    if (registros++ % 256 === 0) tabela.push(anterior, bit);
  })) {
    if (cep !== ceps[i++]) throw Error('Lista sequencial divergente');
  }
  if (i !== ceps.length) throw Error('Contagem divergente');
  // Cabeçalho, entradas de 8 bytes, arquivo original e margem para leituras de 32 bits.
  const dados = new Uint8Array(8 + tabela.length * 4 + seq.length + 4);
  const cab = new Uint32Array(dados.buffer, 0, 2 + tabela.length);
  cab[0] = tabela.length / 2;
  cab[1] = ceps[i - 1];
  cab.set(tabela, 2);
  dados.set(seq, cab.byteLength);
  return dados;
}

// Tabela de decodificação dos primeiros cinco bits do passo.
const codigos = Uint8Array.from({ length: 32 }, (_, i) => {
  const bits = i.toString(2).padStart(5, '0');
  const p = prefixos.findIndex(v => bits.startsWith(v));
  return p < 0 ? 5 : (passos[p] << 3) | prefixos[p].length;
});

export function abrirSeq(dados: Uint8Array) {
  const [n, fim] = new Uint32Array(dados.buffer, dados.byteOffset, 2);
  const tabela = new Uint32Array(dados.buffer, dados.byteOffset + 8, n * 2);
  const seq = new DataView(dados.buffer, dados.byteOffset + 8 + n * 8);
  const janela = (p: number) => (seq.getUint32(p >>> 3) << (p & 7)) | (seq.getUint8((p >>> 3) + 4) >>> (8 - (p & 7)));
  return (cep: number) => {
    if (cep <= 0 || cep > fim) return false;
    let lo = 0, hi = n;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (tabela[mid * 2] < cep) lo = mid;
      else hi = mid;
    }
    let anterior = tabela[lo * 2], pos = tabela[lo * 2 + 1];
    for (;;) {
      const codigo = codigos[janela(pos) >>> 27];
      pos += codigo & 7;
      let passo = codigo >>> 3;
      if (!passo) {
        const k = Math.clz32(janela(pos));
        pos += k;
        passo = janela(pos) >>> (31 - k);
        pos += k + 1;
      }
      const k = Math.clz32(janela(pos));
      pos += k;
      const quantidade = janela(pos) >>> (31 - k);
      pos += k + 1;
      const ultimo = anterior + passo * quantidade;
      if (cep <= ultimo) return (cep - anterior) % passo === 0;
      anterior = ultimo;
    }
  };
}
