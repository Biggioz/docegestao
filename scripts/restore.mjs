import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
export function restoreBackup(backupDir, destination) {
  const source = path.resolve(backupDir),
    target = path.resolve(destination);
  if (fs.existsSync(target))
    throw new Error('Restaure somente em uma pasta nova. Nenhum dado existente será substituído.');
  const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
  if (manifest.format !== 1 || !manifest.files['docegestao.sqlite'])
    throw new Error('Manifesto inválido.');
  for (const [relative, expected] of Object.entries(manifest.files)) {
    const full = path.resolve(source, relative);
    if (
      !full.startsWith(source + path.sep) ||
      (!['docegestao.sqlite'].includes(relative) && !relative.startsWith('assets/'))
    )
      throw new Error('Caminho inválido no backup.');
    if (createHash('sha256').update(fs.readFileSync(full)).digest('hex') !== expected)
      throw new Error('Backup danificado: ' + relative);
  }
  fs.mkdirSync(target, { recursive: true, mode: 0o700 });
  for (const relative of Object.keys(manifest.files)) {
    const dest = path.join(target, relative);
    fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
    fs.copyFileSync(path.join(source, relative), dest, fs.constants.COPYFILE_EXCL);
  }
  const db = new DatabaseSync(path.join(target, 'docegestao.sqlite'));
  try {
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw new Error('Banco inconsistente.');
    db.exec(
      'PRAGMA foreign_keys=ON; BEGIN IMMEDIATE; DELETE FROM sessions; UPDATE resets SET used=1; UPDATE links SET revoked=1; DELETE FROM idempotency; COMMIT;',
    );
  } finally {
    db.close();
  }
  return target;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2] || !process.argv[3])
    throw new Error('Uso: node scripts/restore.mjs PASTA_BACKUP NOVA_PASTA_DADOS');
  console.log('Restauração verificada em:', restoreBackup(process.argv[2], process.argv[3]));
}
