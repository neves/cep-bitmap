import { carregarCeps, salvar } from './base';

// Prefixos dos passos mais frequentes. 11111 indica um passo explícito.
export const passos = [2, 1, 10, 5, 3, 4, 8, 6, 20];
export const prefixos = ['00', '01', '100', '101', '1100', '1101', '11100', '11101', '11110'];

class Escritor {
  private bytes: Uint8Array;
  private pos = 0;
  constructor(capacidade: number) {
    this.bytes = new Uint8Array(capacidade);
  }
  private parcial = 0;
  private usados = 0;

  escrever(valor: number, largura: number) {
    for (let i = largura - 1; i >= 0; i--) {
      this.parcial = (this.parcial << 1) | ((valor >>> i) & 1);
      if (++this.usados === 8) {
        if (this.pos === this.bytes.length) throw Error('Capacidade excedida');
        this.bytes[this.pos++] = this.parcial;
        this.parcial = this.usados = 0;
      }
    }
  }

  gamma(n: number) {
    const k = 31 - Math.clz32(n);
    this.escrever(0, k);
    this.escrever(n, k + 1);
  }

  finalizar() {
    if (this.usados) this.escrever(0, 8 - this.usados);
    return this.bytes.subarray(0, this.pos);
  }
}

export function gerar(ceps: Uint32Array) {
  const bits = new Escritor(4 + 8 * ceps.length);
  bits.escrever(ceps.length, 32);
  let varint = 0, gamma = 0, registros = 0;
  for (let i = 0; i < ceps.length;) {
    const passo = ceps[i] - (i ? ceps[i - 1] : 0);
    if (passo <= 0) throw Error('CEPs inválidos ou fora de ordem');
    const inicio = i++;
    while (i < ceps.length && ceps[i] - ceps[i - 1] === passo) i++;
    if (ceps[i - 1] > 99999999) throw Error('CEP acima de oito dígitos');
    const quantidade = i - inicio;
    const largura = 32 - Math.clz32(passo);
    varint += quantidade * Math.ceil(largura / 7);
    gamma += quantidade * (2 * largura - 1);
    const indice = passos.indexOf(passo);
    if (indice < 0) {
      bits.escrever(31, 5);
      bits.gamma(passo);
    } else {
      const p = prefixos[indice];
      bits.escrever(parseInt(p, 2), p.length);
    }
    bits.gamma(quantidade);
    registros++;
  }
  return { dados: bits.finalizar(), varint, gamma: Math.ceil(gamma / 8), registros };
}

// Lê diretamente dos bytes mapeados, sem montar a lista de CEPs em memória.
export function* lerCeps(dados: Uint8Array = Bun.mmap('dados/ceps.seq'),
  inicioRegistro?: (anterior: number, bit: number) => void) {
  let pos = 0;
  function ler(n: number) {
    if (pos + n > dados.length * 8) throw Error('Arquivo truncado');
    let valor = 0;
    while (n--) {
      valor = valor * 2 + ((dados[pos >>> 3] >>> (7 - (pos & 7))) & 1);
      pos++;
    }
    return valor;
  }
  function gamma() {
    let k = 0;
    while (!ler(1)) if (++k > 26) throw Error('Inteiro inválido');
    return 2 ** k + ler(k);
  }
  let faltam = ler(32), cep = 0;
  while (faltam) {
    inicioRegistro?.(cep, pos);
    let indice = ler(2);
    for (const limite of [2, 4, 6]) {
      if (indice < limite) break;
      indice = limite + (indice - limite) * 2 + ler(1);
    }
    const passo = passos[indice] ?? gamma();
    const quantidade = gamma();
    if (quantidade > faltam || cep + passo * quantidade > 99999999) throw Error('Sequência inválida');
    faltam -= quantidade;
    for (let i = 0; i < quantidade; i++) yield cep += passo;
  }
  const sobra = dados.length * 8 - pos;
  if (sobra > 7 || ler(sobra)) throw Error('Dados excedentes');
}

export function* lerFixos(dados: Uint8Array = Bun.mmap('dados/ceps.27bits')) {
  let valor = 0, largura = 0;
  for (const byte of dados) {
    valor = valor * 256 + byte;
    largura += 8;
    if (largura >= 27) {
      largura -= 27;
      yield Math.floor(valor / (1 << largura));
      valor &= (1 << largura) - 1;
    }
  }
  if (largura > 7 || valor) throw Error('Arquivo de 27 bits inválido');
}

async function validarESalvar(destino: string, dados: Uint8Array, ceps: Uint32Array, leitor: typeof lerCeps) {
  let i = 0;
  for (const cep of leitor(dados)) {
    if (cep !== ceps[i++]) throw Error('Divergência na linha ' + i);
  }
  if (i !== ceps.length) throw Error('Contagem divergente');
  await salvar(destino, dados);
}

if (import.meta.main) {
  const lista = carregarCeps();
  const n = lista.length;
  const { dados, varint, gamma, registros } = gerar(lista);
  await validarESalvar('dados/ceps.seq', dados, lista, lerCeps);
  const fixos = new Escritor(Math.ceil(n * 27 / 8));
  for (const cep of lista) fixos.escrever(cep, 27);
  const bruto = fixos.finalizar();
  await validarESalvar('dados/ceps.27bits', bruto, lista, lerFixos);
  console.log({ n, registros, uint32: n * 4, bits27: bruto.length, varint, gamma, sequencial: dados.length });
}
