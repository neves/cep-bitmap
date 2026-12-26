import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { carregarCeps } from './base';
import { bitmap } from './bitmap-ceps';
import { gerar, lerCeps } from './sequencial-ceps';

test('SQLite ordenado, primeiro bit, lacunas e mudança de byte', () => {
  const dir = mkdtempSync(tmpdir() + '/cep-bitmap-');
  try {
    const caminho = dir + '/teste.sqlite';
    using db = new Database(caminho, { create: true });
    db.exec('CREATE TABLE endereco(cep INTEGER)');
    expect(() => carregarCeps(caminho)).toThrow('vazia');
    db.exec('INSERT INTO endereco VALUES (1001008), (1001000), (1001002), (1001007)');
    const ceps = carregarCeps(caminho);
    expect([...ceps]).toEqual([1001000, 1001002, 1001007, 1001008]);
    expect([...bitmap(ceps)]).toEqual([133, 1]);
    expect([...lerCeps(gerar(ceps).dados)]).toEqual([...ceps]);
    db.exec('INSERT INTO endereco VALUES (1001002)');
    expect(() => carregarCeps(caminho)).toThrow('duplicado');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
