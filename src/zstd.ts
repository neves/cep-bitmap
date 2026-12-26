import { salvar } from './base';

export const niveis = [1, 3, 6, 9, 12, 15, 18, 19, 22];

export async function compactar(origem: string, original: Uint8Array, nivel: number, repeticoes: number) {
  const tempos: number[] = [];
  let dados: Buffer;
  for (let i = 0; i < repeticoes; i++) {
    const inicio = performance.now();
    const r = Bun.spawnSync(['zstd', '--single-thread', '--ultra', '-' + nivel, '-qc', origem]);
    tempos.push(performance.now() - inicio);
    if (r.exitCode) throw Error(r.stderr.toString());
    dados = r.stdout;
    if (!Buffer.from(original.buffer, original.byteOffset, original.length).equals(Bun.zstdDecompressSync(dados))) {
      throw Error('Divergência em ' + origem);
    }
  }
  await salvar(origem + '.' + nivel + '.zst', dados!);
  console.log(origem, nivel, dados!.length, 'bytes', tempos.sort((a,b) => a - b).map(t => t.toFixed(1)), 'ms');
}
