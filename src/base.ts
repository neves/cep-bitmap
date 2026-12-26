import { Database } from 'bun:sqlite';
import { mkdirSync, renameSync, rmSync } from 'node:fs';

export function carregarCeps(caminho = Bun.env.CEP_SQLITE) {
  if (!caminho) throw Error('Defina CEP_SQLITE ou execute a tarefa pelo mise');
  using db = new Database(caminho, { readonly: true });
  db.exec('BEGIN');
  const { n } = db.query<{ n: number }, []>('SELECT count(*) AS n FROM endereco').get()!;
  if (!n) throw Error('Base de CEPs vazia');
  const ceps = new Uint32Array(n);
  let i = 0;
  for (const { cep } of db.query<{ cep: number }, []>('SELECT cep FROM endereco ORDER BY cep').iterate()) {
    if (!Number.isInteger(cep) || cep <= (ceps[i - 1] ?? 0) || cep > 99999999) {
      throw Error('CEP inválido ou duplicado na posição ' + (i + 1));
    }
    ceps[i++] = cep;
  }
  db.exec('COMMIT');
  return ceps;
}

export async function salvar(destino: string, dados: Uint8Array) {
  mkdirSync('dados', { recursive: true });
  const tmp = destino + '.' + process.pid;
  try {
    await Bun.write(tmp, dados);
    renameSync(tmp, destino);
  } finally {
    rmSync(tmp, { force: true });
  }
}
