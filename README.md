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
