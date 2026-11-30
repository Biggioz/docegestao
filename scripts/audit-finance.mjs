import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { repository } from '../src/db.js';
import { financialAudit } from '../src/finance.js';

// Does not initialize/migrate the database, create a session or repair records.
const file = path.resolve(process.argv[2] || 'data/docegestao.sqlite');
const output = path.resolve(process.argv[3] || 'artifacts/financial-audit-state.json');
const db = new DatabaseSync(file, { readOnly: true });
try {
  const tenants = db.prepare('SELECT id FROM tenants ORDER BY id').all();
  const reports = tenants.map((t, index) => ({
    company: index + 1,
    ...financialAudit(repository(db, { tenantId: t.id })),
  }));
  const files = [];
  for (const root of ['src', 'web', 'test', 'docs/sources']) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else
          files.push({
            path: p.replaceAll('\\', '/'),
            sha256: createHash('sha256').update(fs.readFileSync(p)).digest('hex'),
          });
      }
    };
    walk(root);
  }
  fs.writeFileSync(
    output,
    JSON.stringify(
      {
        asOf: new Date().toISOString(),
        mode: 'read-only',
        database: path.basename(file),
        personalData:
          'Nomes, contatos, valores comerciais e IDs de empresa omitidos; IDs de registros somente em divergências.',
        companies: reports,
        files,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      output,
      companies: reports.length,
      errors: reports.reduce(
        (s, r) => s + r.issues.filter((i) => i.severity === 'error').length,
        0,
      ),
      warnings: reports.reduce(
        (s, r) => s + r.issues.filter((i) => i.severity === 'warning').length,
        0,
      ),
    }),
  );
} finally {
  db.close();
}
