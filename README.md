# cep-bitmap

Gera arquivos binários para consultar a existência de CEPs brasileiros e compara o tamanho e o tempo de consulta de diferentes representações. Usa Bun e o SQLite consolidado do [projeto cep](https://github.com/neves/cep).

## Como usar

Instale o mise e, para os benchmarks de compactação, o executável `zstd`. Não há dependências npm. Na raiz do projeto, execute os comandos um por vez.

```sh
mise trust
mise install
mise run testar
mise run bitmap-ceps
```

O [mise.toml](mise.toml) define `CEP_SQLITE` com o caminho padrão `../cep/dados/cep.sqlite`, relativo à raiz deste repositório. Para escolher outra base, defina a variável antes de executar as tarefas.

```sh
export CEP_SQLITE=/caminho/para/cep.sqlite
mise run bitmap-ceps
```

Todos os geradores e benchmarks leem a tabela `endereco` em modo somente leitura. A coluna `cep` deve conter inteiros positivos únicos de até oito dígitos. A consulta ordena os registros por CEP. O SQLite e os arquivos gerados em `dados/` ficam fora do Git.

## Tarefas

| Comando | Resultado |
| --- | --- |
| `mise run bitmap-ceps` | Gera `dados/ceps.bitmap` e informa os limites, a contagem e o tamanho. |
| `mise run sequencial-ceps` | Gera `dados/ceps.seq` e `dados/ceps.27bits` e verifica cada CEP. |
| `mise run benchmark-ceps` | Compara o bitmap, a busca binária em Uint32Array e uma implementação de Roaring em TypeScript. |
| `mise run benchmark-indices` | Gera `dados/ceps.ef` e `dados/ceps.seq.idx` e compara as consultas com o bitmap. |
| `mise run benchmark-compactar` | Mede três compactações por nível Zstd em uma thread, valida os bytes e compacta a lista sequencial no nível 22. |
| `mise run benchmark-descompactar` | Mede o Bun em memória e o Zstd no terminal. Gera os arquivos compactados ausentes ou de outra base antes das medições. |

Os benchmarks de consulta usam 300 mil buscas por cenário, três rodadas de aquecimento e nove medições. A mediana em nanossegundos exclui a leitura do banco e a construção dos índices. Os cenários usam CEPs presentes, ausentes e uma mistura de 50% de cada. Para uma verificação rápida, use `BENCH_CONSULTAS=2000 mise run benchmark-indices`.

## Formatos

O bitmap é um vetor de bits sem cabeçalho. Guarde o primeiro CEP informado pelo gerador junto com a versão do arquivo. A posição zero representa esse CEP. Dentro de cada byte, a ordem começa pelo bit menos significativo.

```ts
const dados = await Bun.file('dados/ceps.bitmap').bytes();

function existe(cep: number, primeiro: number) {
  const i = cep - primeiro;
  return Number.isInteger(i) && i >= 0 && i < dados.length * 8
    && (dados[i >>> 3] & (1 << (i & 7))) !== 0;
}
```

A lista de 27 bits armazena cada inteiro do bit mais significativo ao menos significativo. A lista sequencial começa com a contagem de 32 bits e representa progressões por passo e número de repetições. Os leitores `lerFixos()` e `lerCeps()` de [sequencial-ceps.ts](src/sequencial-ceps.ts) percorrem os arquivos mapeados em memória. Para exibir zeros à esquerda, use `String(cep).padStart(8, '0')`.

O formato Elias-Fano guarda cinco bits inferiores por CEP e indexa os delimitadores a cada 64 grupos. A lista indexada inclui o conteúdo sequencial e um ponto de partida a cada 256 progressões. Os leitores `abrirEF` e `abrirSeq` de [indices-ceps.ts](src/indices-ceps.ts) recebem os bytes de um arquivo gerado pelo projeto e retornam uma função de consulta.

## Comparação de duas fontes de CEPs

Para comparar duas fontes ou versões históricas, cada posição precisa representar o mesmo CEP em ambos os bitmaps. **O gerador atual usa o menor CEP de cada base como origem.** Se as origens forem diferentes, comparar diretamente os arquivos produz resultados incorretos, mesmo que tenham o mesmo tamanho.

Para comparações recorrentes, a proposta é usar origem zero, ordem de bits do menos para o mais significativo e tamanho fixo de 12.500.000 bytes por fonte. Assim, os 100 milhões de valores de `00000000` a `99999999` têm posições reservadas. A posição de cada CEP é seu próprio valor inteiro. Para converter arquivos atuais, desloque os bits pela origem de cada arquivo e preencha as posições restantes com zeros. Copiar bytes inteiros só funciona se a origem for múltipla de oito.

Com A como versão anterior e B como versão nova, aplique a operação a cada par de palavras alinhadas.

| Objetivo | Operação |
| --- | --- |
| CEPs comuns | `A & B` |
| Todos os CEPs | `A \| B` |
| Removidos ou exclusivos de A | `A & ~B` |
| Adicionados ou exclusivos de B | `B & ~A` |
| Todas as divergências | `A ^ B` |

Para testar apenas igualdade, use `Buffer.compare` sobre os bytes alinhados. Para obter as divergências no formato fixo proposto, use o exemplo abaixo.

```ts
function divergencias(a: ArrayBuffer, b: ArrayBuffer) {
  if (a.byteLength !== 12_500_000 || b.byteLength !== 12_500_000) {
    throw Error('Esperados dois bitmaps de tamanho fixo com origem zero');
  }
  const anterior = new Uint32Array(a);
  const atual = new Uint32Array(b);
  const diferenca = new Uint32Array(anterior.length);
  for (let i = 0; i < diferenca.length; i++) {
    diferenca[i] = anterior[i] ^ atual[i];
  }
  return new Uint8Array(diferenca.buffer);
}
```

A comparação completa percorre 3.125.000 palavras de 32 bits. Para um universo de U posições e palavras de w bits, são O(⌈U/w⌉) operações. Contar ou listar os CEPs divergentes exige trabalho adicional. Os benchmarks de consulta individual deste projeto não medem essa comparação. Se as fontes já estiverem ordenadas e a comparação for pontual, vale medir também a intercalação das listas em O(n + m), incluindo o custo de gerar os bitmaps na alternativa binária.
