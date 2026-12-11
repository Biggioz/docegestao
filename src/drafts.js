import { fail, integer, text } from './security.js';
import { audit, repository } from './db.js';
import { assetExists } from './domain.js';

function checkScope(ctx, b) {
  if (b.scope && (b.scope.tenantId !== ctx.tenantId || b.scope.userId !== ctx.userId))
    fail('A sessão ou empresa mudou. Reabra o formulário no espaço correto.', 409);
}

const fields = {
  customer: 'name phone email marketing marketingEvidence opposed',
  product: 'name price kind shelfDays minMargin photoId',
  order:
    'customerId productId quantity price quickName quickPhone dueAt mode address discount freight notes',
  purchase: 'documentKey supplier date description category ingredientId amount total',
  recipe:
    'yield ingredientId amount energyKind rate unitPrice minutes sharePercent bottleMass evidence measured extra extraComplete activeMinutes passiveMinutes',
  'guided-recipe':
    'productId name preparation instructions yield ingredientId newName sourceIngredient unit amount referenceAmount referenceTotal activeHours activeMinutes noHeating extra extraComplete extraDescription includedLabor costsReviewed equipmentId device equipmentName energyKind rate unitPrice bottleMass bottlePrice equipmentEvidence equipmentMinutes preheatMinutes sharePercent',
};
const decode = (r) =>
  r && {
    key: r.key,
    kind: r.kind,
    version: r.version,
    status: r.status,
    updatedAt: r.updated_at,
    ...JSON.parse(r.data),
  };
export function listDrafts(db, ctx) {
  return db
    .prepare(
      "SELECT * FROM drafts WHERE tenant_id=? AND user_id=? AND status IN ('active','discarded') ORDER BY updated_at DESC",
    )
    .all(ctx.tenantId, ctx.userId)
    .map(decode);
}
export function getDraft(db, ctx, key) {
  text(key, 'o rascunho', 120);
  const row = decode(
    db
      .prepare('SELECT * FROM drafts WHERE tenant_id=? AND user_id=? AND key=?')
      .get(ctx.tenantId, ctx.userId, key),
  );
  if (!row) fail('Rascunho não encontrado.', 404);
  return row;
}
function payload(db, ctx, b) {
  if (!Object.hasOwn(fields, b.kind)) fail('Tipo de rascunho inválido.');
  const allowed = new Set(
      (
        fields[b.kind] +
        (b.kind === 'guided-recipe'
          ? ' equipmentSnapshot equipmentVersion equipmentEdited estimateMode profileId powerSource fuelKind timeOrigin tariffSource tariffDate measured sharedParts sharedPosition shareEvidence extraKinds materialIngredientId hourMode hourValue hourMonthly hourHours outputUnit outputAmount waterMode waterLiters waterTariff waterSource waterDate portionName portionUnit portionAmount portionQty'
          : '')
      ).split(' '),
    ),
    d = b.data;
  if (!d || !Array.isArray(d.values) || d.values.length > 1800 || JSON.stringify(d).length > 120000)
    fail('Rascunho fora do limite.');
  const values = d.values.map((v) => {
    if (
      !v ||
      !allowed.has(v.name) ||
      typeof v.value !== 'string' ||
      v.value.length > (v.name === 'instructions' ? 5000 : 1500) ||
      typeof v.checked !== 'boolean'
    )
      fail('Campo de rascunho inválido.');
    if (v.name === 'photoId' && v.value) assetExists(db, ctx, v.value);
    return { name: v.name, value: v.value, checked: v.checked };
  });
  const context = {},
    r = repository(db, ctx),
    source = d.context || {};
  for (const k of ['id', 'productId', 'expectedRecipeId']) {
    if (source[k]) {
      context[k] = text(source[k], 'a referência do rascunho', 80);
      const type =
        k === 'expectedRecipeId'
          ? 'recipe'
          : k === 'productId' || b.kind === 'product'
            ? 'product'
            : b.kind === 'customer'
              ? 'customer'
              : 'order';
      r.get(type, context[k]);
    }
  }
  if (source.version != null) context.version = integer(source.version, 'a versão', 1);
  if (source.source)
    context.source = ['XML', 'manual'].includes(source.source) ? source.source : 'manual';
  const counts = {};
  for (const k of ['order', 'recipe', 'purchase', 'guided', 'equipment', 'portion'])
    counts[k] = integer(d.counts?.[k] ?? 0, 'as linhas', 0, 200);
  return {
    data: {
      values,
      context,
      counts,
      step: integer(d.step ?? 0, 'a etapa', 0, 10),
      focus: allowed.has(d.focus) ? d.focus : '',
      schemaVersion: 1,
    },
  };
}
export function saveDraft(db, ctx, key, b) {
  checkScope(ctx, b);
  text(key, 'o identificador do rascunho', 120);
  if (!/^[a-zA-Z0-9:_-]{1,120}$/.test(key)) fail('Identificador de rascunho inválido.');
  const old = db
    .prepare('SELECT version,status,kind FROM drafts WHERE tenant_id=? AND user_id=? AND key=?')
    .get(ctx.tenantId, ctx.userId, key);
  if (old && old.kind !== b.kind) fail('Tipo de rascunho não pode mudar.', 409);
  if ((old?.version ?? 0) !== b.version || (old && old.status !== 'active'))
    fail('Este rascunho mudou. Reabra ou salve uma cópia antes de continuar.', 409);
  if (
    !old &&
    db
      .prepare(
        "SELECT count(*) n FROM drafts WHERE tenant_id=? AND user_id=? AND status!='completed'",
      )
      .get(ctx.tenantId, ctx.userId).n >= 100
  )
    fail('Limite de 100 rascunhos atingido. Conclua os rascunhos pendentes.', 409);
  const p = payload(db, ctx, b),
    now = new Date().toISOString();
  db.prepare(
    `INSERT INTO drafts VALUES(?,?,?,?,?,'active',?,?) ON CONFLICT(tenant_id,user_id,key) DO UPDATE SET version=excluded.version,data=excluded.data,updated_at=excluded.updated_at`,
  ).run(ctx.tenantId, ctx.userId, key, b.kind, (old?.version ?? 0) + 1, JSON.stringify(p), now);
  if (!old) audit(db, ctx, 'draft.created', key, { kind: b.kind });
  return getDraft(db, ctx, key);
}
export function transitionDraft(db, ctx, key, b, status) {
  checkScope(ctx, b);
  const old = getDraft(db, ctx, key);
  if (old.version !== b.version) fail('O rascunho mudou. Reabra para revisar.', 409);
  if (status === 'active' ? old.status !== 'discarded' : old.status !== 'active')
    fail('Esta ação não está disponível para o rascunho.', 409);
  db.prepare(
    'UPDATE drafts SET status=?,version=version+1,updated_at=? WHERE tenant_id=? AND user_id=? AND key=? AND version=?',
  ).run(status, new Date().toISOString(), ctx.tenantId, ctx.userId, key, b.version);
  audit(db, ctx, 'draft.' + status, key, { previousVersion: old.version });
  return getDraft(db, ctx, key);
}
