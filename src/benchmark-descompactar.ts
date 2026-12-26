import { carregarCeps, salvar } from './base';
import { bitmap } from './bitmap-ceps';
import { compactar, niveis } from './zstd';
import { Buffer } from 'node:buffer';

const base = 'dados/ceps.bitmap';
const original = Buffer.from(bitmap(carregarCeps()));
await salvar(base, original);
const arquivos = [];
for (const nivel of niveis) {
  const caminho = base + '.' + nivel + '.zst';
  const arquivo = Bun.file(caminho);
  if (!(await arquivo.exists()) || !original.equals(Bun.zstdDecompressSync(await arquivo.bytes()))) {
    await compactar(base, original, nivel, 1);
  }
  const dados = await Bun.file(caminho).bytes();
  arquivos.push({ nivel, caminho, dados, bun: [] as number[], cli: [] as number[] });
}

const aquecimento = 3, rodadas = 27;
for (const modo of ['bun', 'cli'] as const) {
  for (let rodada = 0; rodada < aquecimento + rodadas; rodada++) {
    // Alterna o nível inicial para distribuir o efeito da ordem de execução.
    for (let i = 0; i < arquivos.length; i++) {
      const a = arquivos[(rodada + i) % arquivos.length];
      let ms: number;
      if (modo === 'bun') {
        const inicio = performance.now();
        const resultado = Bun.zstdDecompressSync(a.dados);
        ms = performance.now() - inicio;
        if (!original.equals(resultado)) throw Error('Divergência em ' + a.caminho);
      } else {
        const inicio = performance.now();
        const proc = Bun.spawnSync(['zstd', '--single-thread', '-qdc', a.caminho], { stdout: 'ignore' });
        ms = performance.now() - inicio;
        if (proc.exitCode !== 0) throw Error(proc.stderr.toString());
      }
      if (rodada >= aquecimento) a[modo].push(ms);
    }
  }
}

function resumo(ms: number[]) {
  ms.sort((a, b) => a - b);
  return [0.5, 0.95].map(p => Number(ms[Math.ceil(p * ms.length) - 1].toFixed(2)));
}
console.log('Nível | bytes | Bun mediana e p95 (ms) | CLI mediana e p95 (ms)');
for (const a of arquivos) console.log(a.nivel, a.dados.length, ...resumo(a.bun), ...resumo(a.cli));
