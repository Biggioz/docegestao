import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { database } from '../src/db.js';
import { createBackup } from '../scripts/backup.mjs';
import { restoreBackup } from '../scripts/restore.mjs';
import { DatabaseSync } from 'node:sqlite';

test('backup online e restauração preservam banco/imagem e revogam acesso antigo', async () => {
  const parent = path.resolve(os.tmpdir()),
    root = fs.mkdtempSync(path.join(parent, 'docegestao-backup-test-')),
    source = path.join(root, 'source'),
    backup = path.join(root, 'snapshot'),
    restored = path.join(root, 'restored');
  const db = database(source);
  try {
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(
      'u',
      'test@example.test',
      'Teste',
      'hash',
      '2026-11-06',
    );
    db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run('t', 'DEMONSTRAÇÃO');
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(
      'old',
      'u',
      't',
      'csrf',
      Date.now() + 100000,
      Date.now(),
    );
    db.prepare('INSERT INTO resets VALUES(?,?,?,0)').run('old', 'u', Date.now() + 100000);
    db.prepare('INSERT INTO audit(tenant_id,event,details,created_at) VALUES(?,?,?,?)').run(
      't',
      'test',
      '{}',
      '2026-11-06',
    );
    fs.mkdirSync(path.join(source, 'assets', 't'), { recursive: true });
    fs.writeFileSync(path.join(source, 'assets', 't', 'sample.webp'), 'test-image');
    await createBackup(source, backup);
    restoreBackup(backup, restored);
    const check = new DatabaseSync(path.join(restored, 'docegestao.sqlite'));
    assert.equal(check.prepare('SELECT count(*) n FROM users').get().n, 1);
    assert.equal(check.prepare('SELECT count(*) n FROM audit').get().n, 1);
    assert.equal(check.prepare('SELECT count(*) n FROM sessions').get().n, 0);
    assert.equal(check.prepare('SELECT used FROM resets').get().used, 1);
    check.close();
    assert.equal(
      fs.readFileSync(path.join(restored, 'assets', 't', 'sample.webp'), 'utf8'),
      'test-image',
    );
    assert.throws(() => restoreBackup(backup, restored), /pasta nova/);
    fs.appendFileSync(path.join(backup, 'assets', 't', 'sample.webp'), 'tamper');
    assert.throws(() => restoreBackup(backup, path.join(root, 'bad')), /danificado/);
    await assert.rejects(() => createBackup(source, path.join(source, 'bad')), /fora/);
  } finally {
    db.close();
    const resolved = path.resolve(root);
    if (
      path.dirname(resolved) !== parent ||
      !path.basename(resolved).startsWith('docegestao-backup-test-')
    )
      throw new Error('Unsafe cleanup');
    fs.rmSync(resolved, { recursive: true, force: true });
  }
});
