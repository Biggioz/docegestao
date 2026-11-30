import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
export async function createBackup(dataDir, destination) {
  const source = path.resolve(dataDir),
    target = path.resolve(destination);
  if (target === source || target.startsWith(source + path.sep))
    throw new Error('Backup deve ficar fora da pasta de dados.');
  if (fs.existsSync(target)) throw new Error('Escolha uma pasta nova para o backup.');
  fs.mkdirSync(target, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(source, 'docegestao.sqlite'), { readOnly: true });
  try {
    await backup(db, path.join(target, 'docegestao.sqlite'));
  } finally {
    db.close();
  }
  // Imagens são imutáveis: arquivos adicionais após o snapshot são inofensivos.
  if (fs.existsSync(path.join(source, 'assets')))
    fs.cpSync(path.join(source, 'assets'), path.join(target, 'assets'), {
      recursive: true,
      errorOnExist: true,
    });
  const files = {};
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else
        files[path.relative(target, p).replaceAll('\\', '/')] = createHash('sha256')
          .update(fs.readFileSync(p))
          .digest('hex');
    }
  }
  walk(target);
  fs.writeFileSync(
    path.join(target, 'manifest.json'),
    JSON.stringify(
      {
        format: 1,
        createdAt: new Date().toISOString(),
        files,
        notice:
          'Privado. Sessões e tokens serão revogados na restauração. E-mails locais não foram copiados.',
      },
      null,
      2,
    ),
  );
  return target;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2] || path.join('artifacts', 'backups', randomUUID());
  console.log(
    'Backup privado criado em:',
    await createBackup(process.env.DATA_DIR || 'data', target),
  );
}
