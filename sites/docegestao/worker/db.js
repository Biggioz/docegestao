import { randomUUID } from 'node:crypto';

export function database() {
  throw new Error('Use a sessão de dados vinculada à identidade Sites.');
}
export function transaction(db, fn) {
  const before = structuredClone(db.state),
    dirty = db.dirty;
  try {
    return fn();
  } catch (e) {
    db.state = before;
    db.dirty = dirty;
    throw e;
  }
}
export function audit(db, ctx, event, entityId = null, details = {}) {
  db.state.audit.push({
    seq: db.state.audit.length + 1,
    tenant_id: ctx.tenantId,
    actor_id: ctx.userId || null,
    event,
    entity_id: entityId,
    details: JSON.stringify(details),
    created_at: new Date().toISOString(),
  });
  db.dirty = true;
}
const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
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
      return db.state.records
        .filter((r) => r.tenant_id === ctx.tenantId && r.type === type)
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.sequence - a.sequence)
        .map(decode);
    },
    get(type, id) {
      if (typeof id !== 'string' || !id || id.length > 80) fail('Registro não encontrado.', 404);
      const r = decode(
        db.state.records.find(
          (r) => r.tenant_id === ctx.tenantId && r.type === type && r.id === id,
        ),
      );
      if (!r) fail('Registro não encontrado.', 404);
      return r;
    },
    create(type, data) {
      const id = randomUUID(),
        now = new Date().toISOString();
      db.state.records.push({
        tenant_id: ctx.tenantId,
        id,
        type,
        version: 1,
        data: JSON.stringify(data),
        created_at: now,
        updated_at: now,
        sequence: ++db.state.sequence,
      });
      db.dirty = true;
      audit(db, ctx, `${type}.created`, id);
      return this.get(type, id);
    },
    update(type, id, version, data) {
      const old = this.get(type, id);
      if (old.version !== version) fail('Este registro mudou. Atualize a página e revise.');
      const {
        id: _id,
        type: _type,
        version: _v,
        createdAt: _c,
        updatedAt: _u,
        sequence: _s,
        ...clean
      } = data;
      const r = db.state.records.find(
        (r) => r.tenant_id === ctx.tenantId && r.id === id && r.type === type,
      );
      r.data = JSON.stringify(clean);
      r.version++;
      r.updated_at = new Date().toISOString();
      db.dirty = true;
      audit(db, ctx, `${type}.updated`, id, { previousVersion: version });
      return this.get(type, id);
    },
  };
}

// Only the bounded SQL statements used by the retained domain are implemented.
// Unknown statements fail closed; no general SQL or fallback evaluation exists.
export class CloudMemoryDB {
  constructor(state, session) {
    this.state = state;
    this.session = session;
    this.dirty = false;
    this.limits = new Map();
  }
  close() {}
  exec(sql) {
    if (!/^(BEGIN IMMEDIATE|COMMIT|ROLLBACK)$/.test(sql))
      fail('Operação de banco indisponível.', 503);
  }
  prepare(raw) {
    const sql = raw.replace(/\s+/g, ' ').trim();
    return {
      get: (...a) => this.read(sql, a)[0],
      all: (...a) => this.read(sql, a),
      run: (...a) => this.write(sql, a),
    };
  }
  read(sql, a) {
    const s = this.state;
    if (sql.includes('FROM records WHERE tenant_id=?')) {
      let r = s.records.filter((r) => r.tenant_id === a[0]);
      if (sql.includes('AND id=?')) r = r.filter((r) => r.id === a[1]);
      if (sql.includes('AND type=?'))
        r = r.filter((r) => r.type === a[sql.includes('AND id=?') ? 2 : 1]);
      r = r.sort((x, y) => y.created_at.localeCompare(x.created_at) || y.sequence - x.sequence);
      return r;
    }
    if (sql.includes('FROM users WHERE id=?')) return s.users.filter((r) => r.id === a[0]);
    if (sql.includes('FROM users WHERE email=?')) return s.users.filter((r) => r.email === a[0]);
    if (sql.includes('FROM tenants WHERE id=?')) return s.tenants.filter((r) => r.id === a[0]);
    if (sql.includes('FROM memberships m JOIN tenants t'))
      return s.memberships
        .filter((m) => m.user_id === a[0])
        .map((m) => ({ ...s.tenants.find((t) => t.id === m.tenant_id), role: m.role }));
    if (sql.includes('FROM memberships m JOIN users u'))
      return s.memberships
        .filter((m) => m.tenant_id === a[0])
        .map((m) => ({ ...s.users.find((u) => u.id === m.user_id), role: m.role }));
    if (sql.includes('FROM memberships WHERE tenant_id=?'))
      return s.memberships.filter((m) => m.tenant_id === a[0] && m.user_id === a[1]);
    if (sql.includes('FROM memberships WHERE user_id=?'))
      return s.memberships.filter((m) => m.user_id === a[0]);
    if (sql.includes('FROM sessions WHERE hash=?'))
      return this.session?.hash === a[0] ? [this.session] : [];
    if (sql.includes('FROM limits WHERE key=?')) return [this.limits.get(a[0]) || { count: 0 }];
    if (sql.includes('FROM preferences WHERE tenant_id=?'))
      return s.preferences.filter((r) => r.tenant_id === a[0] && r.user_id === a[1]);
    if (sql.includes('FROM drafts WHERE tenant_id=?')) {
      let r = s.drafts.filter((r) => r.tenant_id === a[0] && r.user_id === a[1]);
      if (sql.includes('AND key=?')) r = r.filter((r) => r.key === a[2]);
      if (sql.includes("status!='completed'"))
        return [{ n: r.filter((r) => r.status !== 'completed').length }];
      if (sql.includes('status IN'))
        r = r.filter((r) => ['active', 'discarded'].includes(r.status));
      return r.sort((x, y) => y.updated_at.localeCompare(x.updated_at));
    }
    if (sql.includes('FROM idempotency WHERE tenant_id=?'))
      return s.idempotency.filter((r) => r.tenant_id === a[0] && r.key === a[1]);
    if (sql.includes('FROM links WHERE hash=?'))
      return s.links.filter((r) => r.hash === a[0] && !r.revoked && r.expires > a[1]);
    if (sql.includes('FROM audit WHERE tenant_id=?'))
      return s.audit
        .filter((r) => r.tenant_id === a[0])
        .sort((x, y) => y.seq - x.seq)
        .slice(0, 250);
    if (sql.includes('FROM personal_assets') || sql.includes('FROM assets'))
      return sql.includes('count(*)') ? [{ n: 0, bytes: 0 }] : [];
    fail('Consulta indisponível nesta adaptação.', 503);
  }
  write(sql, a) {
    const s = this.state;
    let changes = 1;
    if (
      sql.startsWith('UPDATE sessions SET last_seen=') ||
      sql.startsWith('DELETE FROM sessions') ||
      sql.startsWith('DELETE FROM limits')
    )
      return { changes: 1 };
    if (sql.startsWith('INSERT INTO limits')) {
      this.limits.set(a[0], { count: (this.limits.get(a[0])?.count || 0) + 1, until: a[1] });
      return { changes: 1 };
    }
    if (sql.startsWith('INSERT INTO idempotency'))
      s.idempotency.push({ tenant_id: a[0], key: a[1], fingerprint: a[2], result: a[3] });
    else if (sql.startsWith('INSERT INTO preferences')) {
      s.preferences = s.preferences.filter((r) => r.tenant_id !== a[0] || r.user_id !== a[1]);
      s.preferences.push({ tenant_id: a[0], user_id: a[1], version: a[2], data: a[3] });
    } else if (sql.startsWith('INSERT INTO drafts')) {
      s.drafts = s.drafts.filter(
        (r) => r.tenant_id !== a[0] || r.user_id !== a[1] || r.key !== a[2],
      );
      s.drafts.push({
        tenant_id: a[0],
        user_id: a[1],
        key: a[2],
        kind: a[3],
        version: a[4],
        status: 'active',
        data: a[5],
        updated_at: a[6],
      });
    } else if (sql.startsWith('UPDATE drafts SET status=')) {
      const r = s.drafts.find(
        (r) => r.tenant_id === a[2] && r.user_id === a[3] && r.key === a[4] && r.version === a[5],
      );
      if (!r) changes = 0;
      else {
        r.status = a[0];
        r.version++;
        r.updated_at = a[1];
      }
    } else if (sql.startsWith('UPDATE links SET revoked=1')) {
      let rows = s.links.filter(
        (r) => r.tenant_id === a[0] && (!sql.includes('order_id=?') || r.order_id === a[1]),
      );
      rows.forEach((r) => (r.revoked = 1));
      changes = rows.length;
    } else if (sql.startsWith('INSERT INTO links'))
      s.links.push({
        hash: a[0],
        tenant_id: a[1],
        order_id: a[2],
        version: a[3],
        expires: a[4],
        snapshot: a[5],
        revoked: 0,
        confirmed_at: null,
      });
    else if (sql.startsWith('UPDATE links SET confirmed_at=')) {
      const l = s.links.find((l) => l.hash === a[1]);
      if (l) l.confirmed_at = a[0];
      else changes = 0;
    } else if (sql.startsWith('UPDATE records SET data=json_set')) {
      const r = s.records.find((r) => r.tenant_id === a[1] && r.id === a[2]);
      if (!r) changes = 0;
      else r.data = JSON.stringify({ ...JSON.parse(r.data), summaryConfirmedAt: a[0] });
    } else if (sql.startsWith('UPDATE users SET name=')) {
      const u = s.users.find((u) => u.id === a[1]);
      if (!u) fail('Pessoa indisponível.', 404);
      u.name = a[0];
    } else if (sql.startsWith('INSERT INTO tenants'))
      s.tenants.push({ id: a[0], name: a[1], settings: '{}', version: 1 });
    else if (sql.startsWith('INSERT INTO memberships')) {
      if (s.memberships.some((m) => m.tenant_id === a[0] && m.user_id === a[1]))
        fail('Acesso já existe.');
      s.memberships.push({ tenant_id: a[0], user_id: a[1], role: a[2] });
    } else if (sql.startsWith('INSERT INTO sessions')) {
      s.activeTenant = a[2];
      s.csrf = a[3];
    } else if (sql.startsWith('UPDATE tenants SET name=')) {
      const t = s.tenants.find((t) => t.id === a[2]);
      if (!t) fail('Empresa indisponível.', 404);
      t.name = a[0];
      t.settings = a[1];
      t.version++;
    } else fail('Gravação indisponível nesta adaptação.', 503);
    if (changes) this.dirty = true;
    return { changes };
  }
}
