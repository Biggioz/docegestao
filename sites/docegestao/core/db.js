import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export function database(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dir, 'docegestao.sqlite'));
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,name TEXT NOT NULL,password TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tenants(id TEXT PRIMARY KEY,name TEXT NOT NULL,settings TEXT NOT NULL DEFAULT '{}',version INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS memberships(tenant_id TEXT NOT NULL REFERENCES tenants(id),user_id TEXT NOT NULL REFERENCES users(id),role TEXT NOT NULL CHECK(role IN ('owner','manager','operator','viewer')),PRIMARY KEY(tenant_id,user_id));
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),tenant_id TEXT NOT NULL REFERENCES tenants(id),csrf TEXT NOT NULL,expires INTEGER NOT NULL,last_seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS resets(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS records(tenant_id TEXT NOT NULL REFERENCES tenants(id),id TEXT NOT NULL,type TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,data TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id));
    CREATE INDEX IF NOT EXISTS records_type ON records(tenant_id,type);
    CREATE TABLE IF NOT EXISTS assets(tenant_id TEXT NOT NULL REFERENCES tenants(id),id TEXT NOT NULL,mime TEXT NOT NULL,bytes INTEGER NOT NULL,PRIMARY KEY(tenant_id,id));
    CREATE TABLE IF NOT EXISTS links(hash TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,order_id TEXT NOT NULL,version INTEGER NOT NULL,expires INTEGER NOT NULL,revoked INTEGER NOT NULL DEFAULT 0,confirmed_at TEXT,snapshot TEXT NOT NULL,FOREIGN KEY(tenant_id,order_id) REFERENCES records(tenant_id,id));
    CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY AUTOINCREMENT,tenant_id TEXT NOT NULL REFERENCES tenants(id),actor_id TEXT,event TEXT NOT NULL,entity_id TEXT,details TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'Audit is append only'); END;
    CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'Audit is append only'); END;
    CREATE TABLE IF NOT EXISTS idempotency(tenant_id TEXT NOT NULL,key TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(tenant_id,key));
    CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS preferences(tenant_id TEXT NOT NULL REFERENCES tenants(id),user_id TEXT NOT NULL REFERENCES users(id),version INTEGER NOT NULL DEFAULT 1,data TEXT NOT NULL,PRIMARY KEY(tenant_id,user_id));
    CREATE TABLE IF NOT EXISTS personal_assets(tenant_id TEXT NOT NULL,asset_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(tenant_id,asset_id),FOREIGN KEY(tenant_id,asset_id) REFERENCES assets(tenant_id,id));
    INSERT OR IGNORE INTO migrations VALUES(1,datetime('now'));
    INSERT OR IGNORE INTO migrations VALUES(2,datetime('now'));
  `);
  transaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS drafts(
      tenant_id TEXT NOT NULL REFERENCES tenants(id), user_id TEXT NOT NULL REFERENCES users(id),
      key TEXT NOT NULL, kind TEXT NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL,
      data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,user_id,key));
      INSERT OR IGNORE INTO migrations VALUES(3,datetime('now'));`);
  });
  return db;
}
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = fn();
    db.exec('COMMIT');
    return value;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
export function audit(db, ctx, event, entityId = null, details = {}) {
  db.prepare(
    'INSERT INTO audit(tenant_id,actor_id,event,entity_id,details,created_at) VALUES(?,?,?,?,?,?)',
  ).run(
    ctx.tenantId,
    ctx.userId || null,
    event,
    entityId,
    JSON.stringify(details),
    new Date().toISOString(),
  );
}
export function repository(db, ctx) {
  const decode = (r) =>
    r && {
      id: r.id,
      type: r.type,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      ...JSON.parse(r.data),
      sequence: r.sequence,
    };
  return {
    list(type) {
      return db
        .prepare(
          'SELECT rowid AS sequence,* FROM records WHERE tenant_id=? AND type=? ORDER BY created_at DESC,rowid DESC',
        )
        .all(ctx.tenantId, type)
        .map(decode);
    },
    get(type, id) {
      if (typeof id !== 'string' || !id || id.length > 80) {
        const e = new Error('Registro não encontrado.');
        e.status = 404;
        throw e;
      }
      const r = decode(
        db
          .prepare('SELECT rowid AS sequence,* FROM records WHERE tenant_id=? AND id=? AND type=?')
          .get(ctx.tenantId, id, type),
      );
      if (!r) {
        const e = new Error('Registro não encontrado.');
        e.status = 404;
        throw e;
      }
      return r;
    },
    create(type, data) {
      const id = randomUUID(),
        now = new Date().toISOString();
      db.prepare('INSERT INTO records VALUES(?,?,?,?,?,?,?)').run(
        ctx.tenantId,
        id,
        type,
        1,
        JSON.stringify(data),
        now,
        now,
      );
      audit(db, ctx, `${type}.created`, id);
      return this.get(type, id);
    },
    update(type, id, version, data) {
      const old = this.get(type, id);
      if (old.version !== version) {
        const e = new Error('Este registro mudou. Atualize a página e revise.');
        e.status = 409;
        throw e;
      }
      const {
        id: _id,
        type: _type,
        version: _v,
        createdAt: _c,
        updatedAt: _u,
        sequence: _s,
        ...clean
      } = data;
      db.prepare(
        'UPDATE records SET data=?,version=version+1,updated_at=? WHERE tenant_id=? AND id=? AND version=?',
      ).run(JSON.stringify(clean), new Date().toISOString(), ctx.tenantId, id, version);
      audit(db, ctx, `${type}.updated`, id, { previousVersion: version });
      return this.get(type, id);
    },
  };
}
