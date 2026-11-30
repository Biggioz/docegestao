import { integer, text, fail } from './security.js';
import { energyProfiles } from './energy-profiles.js';
const opt = (v, n, max = 10000000) => (v == null || v === '' ? null : integer(v, n, 0, max));
const round = (n, d) => Number((n + d / 2n) / d);
export function equipmentData(b) {
  if (!['oven', 'stove', 'microwave', 'mixer', 'blender', 'airfryer', 'other'].includes(b.device))
    fail('Escolha o equipamento.');
  if (!['unknown', 'electric', 'bottled_lpg', 'piped_gn', 'piped_lpg'].includes(b.kind))
    fail('Escolha a fonte de energia.');
  const p = b.mode === 'profile' && energyProfiles.find((p) => p.id === b.profileId);
  if (b.mode === 'profile' && b.profileId && (!p || p.device !== b.device || p.kind !== b.kind))
    fail('Escolha um perfil compatível com o equipamento e combustível.');
  const later = b.mode === 'later';
  return {
    name: text(b.name, 'o nome do equipamento', 120),
    device: b.device,
    kind: b.kind,
    rateMilli:
      later || (b.mode === 'profile' && !p)
        ? null
        : p
          ? p.rateMilli
          : opt(b.rateMilli, 'o consumo'),
    unitPrice: opt(b.unitPrice, 'a tarifa'),
    bottleMassMilli: opt(b.bottleMassMilli, 'a massa do botijão'),
    bottlePrice: opt(b.bottlePrice, 'o valor da recarga'),
    evidence: p
      ? `${p.label} · ${p.verifiedAt} · ${p.version}`
      : text(b.evidence || '', 'a fonte', 250, false),
    measured: !p && !later && b.measured === true,
    mode: b.mode === 'profile' ? 'profile' : later ? 'later' : 'manual',
    profile: p ? { ...p } : null,
    profileId: p?.id || null,
    tariffSource: text(b.tariffSource || b.evidence || '', 'a origem da tarifa', 250, false),
    tariffDate: text(b.tariffDate || '', 'a data da tarifa', 30, false),
  };
}
export function equipmentCost(e, use) {
  const minutes = opt(use.minutes, 'os minutos de utilização', 10000),
    preheat = opt(use.preheatMinutes ?? 0, 'o pré-aquecimento', 10000),
    share = opt(use.sharePercent ?? 100, 'a parcela do ciclo', 100);
  const missing = [];
  let cost = null;
  if (minutes == null || minutes + preheat === 0) missing.push('tempo de uso');
  if (!e.rateMilli || !e.evidence) missing.push('consumo e fonte do equipamento');
  if (!share) missing.push('parcela do ciclo');
  if (e.kind === 'unknown') missing.push('fonte de energia');
  if (e.kind === 'bottled_lpg' ? !e.bottleMassMilli || !e.bottlePrice : !e.unitPrice)
    missing.push('tarifa ou recarga');
  if (e.mode === 'profile' && !e.tariffSource) missing.push('origem da tarifa');
  const parts =
    use.sharedParts == null ? null : integer(use.sharedParts, 'as receitas do ciclo', 1, 100);
  const position = parts ? integer(use.sharedPosition, 'a posição no rateio', 1, parts) : null;
  if (!missing.length) {
    const n = BigInt(e.rateMilli) * BigInt(minutes + preheat) * BigInt(share);
    const divisor = e.kind === 'bottled_lpg' ? 6000n * BigInt(e.bottleMassMilli) : 6000000n;
    const numerator = n * BigInt(e.kind === 'bottled_lpg' ? e.bottlePrice : e.unitPrice);
    cost = parts
      ? round(numerator * BigInt(position), divisor * BigInt(parts)) -
        round(numerator * BigInt(position - 1), divisor * BigInt(parts))
      : e.kind === 'bottled_lpg'
        ? round(n * BigInt(e.bottlePrice), 6000n * BigInt(e.bottleMassMilli))
        : round(n * BigInt(e.unitPrice), 6000000n);
  }
  return {
    equipmentId: e.id,
    equipmentVersion: e.version,
    snapshot: e,
    minutes,
    preheatMinutes: preheat,
    sharePercent: share,
    sharedParts: parts,
    sharedPosition: position,
    shareEvidence: text(use.shareEvidence || '', 'o critério de distribuição', 250, false),
    timeOrigin: use.timeOrigin === 'estimated' ? 'estimated' : 'manual',
    reliability: {
      origin: e.profile ? 'technical-reference' : 'manual',
      review: 'confirmed',
      completeness: cost == null ? 'partial' : 'sufficient',
      precision: e.measured && use.timeOrigin !== 'estimated' ? 'measured' : 'estimated',
    },
    cost,
    missing,
    state:
      cost == null
        ? 'INCOMPLETO'
        : e.measured && use.timeOrigin !== 'estimated'
          ? 'MEDIDO'
          : 'ESTIMADO',
  };
}
export function kitchenEnergy(r, b, previousRecipe) {
  if (b.noHeating === true) {
    if (b.equipmentUses?.length) fail('Confira equipamentos e a opção sem aquecimento.');
    return { kind: 'none', cost: 0, state: 'MEDIDO', uses: [] };
  }
  if (!Array.isArray(b.equipmentUses) || b.equipmentUses.length > 8)
    fail('Confira os equipamentos.');
  const seen = new Set();
  const uses = b.equipmentUses.map((u) => {
    let e;
    if (u.equipmentId) {
      if (u.useStoredSnapshot === true) {
        const saved = previousRecipe?.energy?.uses?.find(
          (x) => x.equipmentId === u.equipmentId && x.equipmentVersion === u.version,
        );
        if (!saved || u.updateConfiguration)
          fail('Use a configuração atual antes de alterar o equipamento da receita.', 409);
        e = saved.snapshot;
      } else {
        e = r.get('equipment', u.equipmentId);
        if (e.version !== u.version) fail('O equipamento mudou. Reabra o preparo.', 409);
      }
      if (seen.has(e.id)) fail('Agrupe o uso do equipamento.');
      seen.add(e.id);
      if (u.updateConfiguration === true)
        e = r.update('equipment', e.id, u.version, equipmentData(u.configuration));
    } else e = r.create('equipment', equipmentData(u.configuration));
    return equipmentCost(e, u);
  });
  return {
    kind: 'equipment',
    uses,
    knownCost: uses.reduce((n, u) => n + (u.cost ?? 0), 0),
    cost:
      uses.length && uses.every((u) => u.cost != null)
        ? uses.reduce((n, u) => n + u.cost, 0)
        : null,
    state:
      uses.some((u) => u.cost == null) || !uses.length
        ? 'INCOMPLETO'
        : uses.every((u) => u.state === 'MEDIDO')
          ? 'MEDIDO'
          : 'ESTIMADO',
  };
}
export function referenceTable() {
  return {
    source:
      'Hipóteses matemáticas do anexo aprovado pelo usuário; não são médias de mercado nem medição do equipamento.',
    date: '2026-11-07',
    rows: [30, 40, 60, 90, 120, 180, 240, 300].map((minutes) => ({
      minutes,
      gas: equipmentCost(
        {
          kind: 'bottled_lpg',
          rateMilli: 107,
          bottleMassMilli: 13000,
          bottlePrice: 12000,
          evidence: 'Hipótese',
        },
        { minutes },
      ).cost,
      electric: equipmentCost(
        { kind: 'electric', rateMilli: 1500, unitPrice: 100, evidence: 'Hipótese' },
        { minutes },
      ).cost,
    })),
    water:
      'Água de limpeza não é inferida pelo tempo. Informe volume e tarifa ou um custo conferido, sem repetir despesa mensal.',
  };
}
