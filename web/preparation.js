import { icon } from './icons.js';
import { inputValue, scaledInteger, refreshNumbers } from './number-inputs.js';
export const devices = [
  ['oven', 'Forno'],
  ['stove', 'Fogão'],
  ['mixer', 'Batedeira'],
  ['blender', 'Liquidificador'],
  ['microwave', 'Micro-ondas'],
  ['airfryer', 'Air fryer'],
  ['other', 'Outro'],
];
const v = (row, name) => inputValue(row.querySelector(`[name="${name}"]`));
const hidden = (c, name, value) =>
  `<input type="hidden" name="${name}" value="${c.h(value ?? '')}">`;
export function choices(c, name, values, selected) {
  return `${hidden(c, name, selected)}<div class="prep-choices" role="group">${values.map(([value, label]) => `<button type="button" data-action="prep-choice" data-field="${name}" data-value="${c.h(value)}" aria-pressed="${String(value) === String(selected)}">${c.h(label)}</button>`).join('')}</div>`;
}
const quick = (c, name, values) =>
  `<div class="prep-choices prep-quick">${values.map(([value, label]) => `<button type="button" data-action="prep-number" data-field="${name}" data-value="${value}" aria-pressed="false">${label}</button>`).join('')}</div>`;
export function compactEquipmentRow(c, u = {}) {
  const device = u.snapshot?.device || u.device || 'oven';
  const saved = u.equipmentId
    ? c.state.data.equipment?.find((e) => e.id === u.equipmentId)
    : u.forceNew
      ? null
      : c.state.data.equipment?.find((e) => e.device === device);
  const historical = !!(
    u.snapshot &&
    saved &&
    u.equipmentVersion != null &&
    u.equipmentVersion !== saved.version
  );
  const e = historical ? u.snapshot : saved || u.snapshot || {},
    id = saved?.id || u.equipmentId || '';
  const kind =
    e.kind ||
    (['mixer', 'blender', 'microwave', 'airfryer'].includes(device) ? 'electric' : 'unknown');
  const power = kind === 'electric' ? 'electric' : kind === 'unknown' ? 'unknown' : 'gas';
  const label = devices.find(([d]) => d === device)?.[1] || 'Equipamento';
  const mode = e.mode || (e.rateMilli != null ? 'manual' : 'profile');
  const number = (label, name, value, attrs = '') =>
    c.field(label, name, value ?? '', 'number', attrs);
  return `<section class="prep-equipment" data-equipment-row data-minimal="true" data-kind="${kind}" data-version="${u.equipmentVersion || e.version || ''}"><header><h4>${icon(device === 'oven' ? 'oven' : device === 'stove' ? 'flame' : 'box')} ${c.h(label)}</h4>${c.button('Remover', 'remove-line', '', 'small ghost')}</header>${hidden(c, 'equipmentVersion', u.equipmentVersion || e.version || '')}${hidden(c, 'equipmentEdited', 'false')}${hidden(c, 'equipmentSnapshot', String(historical))}${historical ? '<p class="notice">Referência preservada da receita. ' + c.button('Usar configuração atual', 'prep-current-equipment', '', 'small ghost') + '</p>' : ''}${hidden(c, 'device', device)}${hidden(c, 'timeOrigin', u.timeOrigin || 'manual')}${c.select('Usar equipamento', 'equipmentId', [['', 'Novo equipamento'], ...(c.state.data.equipment || []).filter((e) => e.device === device).map((e) => [e.id, e.name])], id)}<div data-power ${['mixer', 'blender', 'microwave', 'airfryer'].includes(device) ? 'hidden' : ''}><span>Como ele funciona?</span>${choices(
    c,
    'powerSource',
    [
      ['gas', 'A gás'],
      ['electric', 'Elétrico'],
      ['unknown', 'Não sei'],
    ],
    power,
  )}<div data-fuel><span>Como chega o gás?</span>${choices(
    c,
    'fuelKind',
    [
      ['bottled_lpg', 'Botijão'],
      ['piped_gn', 'Encanado · GN'],
      ['piped_lpg', 'Encanado · GLP'],
      ['unknown', 'Não sei'],
    ],
    power === 'gas' ? kind : 'unknown',
  )}</div></div>${hidden(c, 'energyKind', kind)}<div class="prep-time"><span>Quanto tempo fica ligado?</span>${quick(
    c,
    'equipmentMinutes',
    [
      [15, '15 min'],
      [30, '30 min'],
      [45, '45 min'],
      [60, '1 h'],
    ],
  )}${number('Minutos · outro valor', 'equipmentMinutes', u.minutes, 'min="0" max="10000" step="1"')}</div><details><summary>Não sei o tempo ligado</summary><p>O tempo ativo não é o tempo deste aparelho. Se fizer sentido no seu preparo, confirme esta hipótese e corrija depois.</p>${c.button('Usar tempo ativo como hipótese', 'prep-estimate-time', '', 'small ghost')}</details><div data-time-note class="small-note muted"></div><span>Como calcular?</span>${choices(
    c,
    'estimateMode',
    [
      ['profile', 'Aproximado'],
      ['manual', 'Usar meus dados'],
      ['later', 'Depois'],
    ],
    mode,
  )}<div data-profile-panel>${c.select('Perfil de referência · escolha o mais parecido', 'profileId', [['', 'Sem perfil compatível'], ...(c.state.me.energyProfiles || []).filter((p) => p.device === device && p.kind === kind).map((p) => [p.id, p.label])], e.profile?.id || '')}<details><summary>Como calculamos</summary><div data-profile-source></div></details></div><div data-equipment-config><details data-personal><summary>Melhorar precisão · meus dados</summary>${c.field('Nome ou modelo · opcional', 'equipmentName', e.name || label, 'text', 'maxlength="120"')}${number('Consumo por hora · kWh/h, kg/h ou m³/h', 'rate', e.rateMilli == null ? '' : e.rateMilli / 1000, 'min="0.001" step="0.001"')}${c.field('Fonte do consumo · manual ou medição e data', 'equipmentEvidence', e.profile ? '' : e.evidence || '', 'text', 'maxlength="250"')}${c.check('Medi o consumo do ciclo, não apenas a potência da etiqueta', 'measured', e.measured)}</details></div><details data-tariff><summary>Preço da energia · informar uma vez</summary><div data-bottle>${number('Preço da recarga (R$)', 'bottlePrice', e.bottlePrice == null ? '' : e.bottlePrice / 100, 'min="0.01" step="0.01"')}${number('Massa do botijão (kg)', 'bottleMass', e.bottleMassMilli == null ? '' : e.bottleMassMilli / 1000, 'min="0.001" step="0.001"')}</div><div data-unit-price>${number('Tarifa da sua conta por kWh ou m³ (R$)', 'unitPrice', e.unitPrice == null ? '' : e.unitPrice / 100, 'min="0.01" step="0.01"')}</div>${c.field('Origem da tarifa · conta ou compra', 'tariffSource', e.tariffSource || e.evidence || '', 'text', 'maxlength="250"')}${c.field('Data da tarifa · opcional', 'tariffDate', e.tariffDate || '', 'text', 'maxlength="30"')}<small>Use sua conta, com tributos e adicionais aplicáveis. Não há consulta automática de preços ANP/ANEEL.</small></details><details class="prep-sharing"><summary>Pré-aquecimento e ciclo compartilhado</summary>${number('Pré-aquecimento separado (min)', 'preheatMinutes', u.preheatMinutes ?? 0, 'min="0" max="10000" step="1"')}<p>Se já está no tempo ligado, deixe zero. Informe somente a parcela desta receita.</p>${number('Parcela do ciclo (%)', 'sharePercent', u.sharePercent ?? 100, 'min="1" max="100" step="1"')}${c.field('Critério do rateio · espaço ou quantidade', 'shareEvidence', u.shareEvidence || '', 'text', 'maxlength="250"')}<details><summary>Dividir igualmente e conservar os centavos</summary>${number('Receitas no mesmo ciclo · opcional', 'sharedParts', u.sharedParts, 'min="1" max="100" step="1"')}${number('Posição desta receita no rateio', 'sharedPosition', u.sharedPosition, 'min="1" max="100" step="1"')}<small>Use posições diferentes de 1 até o total, mesmo equipamento e tempo. Esse rateio substitui o percentual e distribui centavos residuais. É uma hipótese de custo; não confirma produção.</small></details></details><div data-equipment-result class="prep-estimate" aria-live="polite">Informe o tempo para calcular.</div></section>`;
}
export function compactKitchenForm(c, rec) {
  const w = rec?.work || {},
    s = c.state.me.financialSettings || {},
    hasHour = s.hourlyTarget != null || (s.monthlyPay != null && s.productiveMinutes > 0);
  const uses = rec?.energy.uses || [];
  const admin = ['owner', 'manager'].includes(c.state.me.role);
  const hours = w.activeMinutes == null ? '' : Math.floor(w.activeMinutes / 60),
    minutes = w.activeMinutes == null ? '' : w.activeMinutes % 60;
  const selected = uses.map((u) => u.snapshot.device);
  return `<div class="prep-fields"><section><h3>1. Quanto tempo você trabalha nesta receita?</h3><p class="small-note muted">Conte preparo, montagem e embalagem. Não inclua esperas sem trabalho.</p><div class="prep-clock"><div><span>Horas</span>${quick(
    c,
    'activeHours',
    [
      [0, '0 h'],
      [1, '1 h'],
      [2, '2 h'],
      [3, '3 h'],
    ],
  )}${c.field('Horas · outro valor', 'activeHours', hours, 'number', 'min="0" max="1000" step="1"')}</div><div><span>Minutos</span>${quick(
    c,
    'activeMinutes',
    [
      [0, '0 min'],
      [10, '10 min'],
      [15, '15 min'],
      [30, '30 min'],
      [45, '45 min'],
    ],
  )}${c.field('Minutos · outro valor', 'activeMinutes', minutes, 'number', 'min="0" max="59" step="1"')}</div></div><div data-work-reference>${
    hasHour
      ? '<small>Valor da hora reutilizado de Minha empresa → Finanças.</small>'
      : `<details><summary>${icon('alert')} Definir valor da minha hora</summary>${
          admin
            ? `${choices(
                c,
                'hourMode',
                [
                  ['direct', 'Informar meu valor'],
                  ['monthly', 'Me ajude a calcular'],
                  ['minimum', 'Referência: salário mínimo'],
                  ['later', 'Completar depois'],
                ],
                'later',
              )}<div data-hour-direct>${c.field('Valor da minha hora (R$)', 'hourValue', '', 'number', 'min="0" step="0.01"')}</div><div data-hour-monthly>${c.field('Quanto quero receber por mês (R$)', 'hourMonthly', '', 'number', 'min="0" step="0.01"')}</div><div data-hour-hours>${c.field('Horas produtivas por mês', 'hourHours', '', 'number', 'min="0.02" max="1666" step="0.01"')}<small>Desconte pausas, compras e administração. Não usamos 220 horas automaticamente.</small></div><p data-hour-minimum hidden class="small-note">Referência oficial de ${c.h(c.state.me.minimumWageReference?.year)}: ${c.cash(c.state.me.minimumWageReference?.monthly)} por mês. Não é remuneração recomendada para autônomos. <a href="${c.h(c.state.me.minimumWageReference?.url)}" target="_blank" rel="noopener noreferrer">Fonte e vigência</a></p>${c.button('Salvar referência para minhas receitas', 'prep-save-hour', '', 'small')}<span data-hour-status role="status"></span>`
            : 'Peça ao proprietário ou gerente para definir a referência financeira.'
        }</details>`
  }</div></section><section><h3>2. O que você usa para preparar?</h3><div class="prep-device-choices" role="group" aria-label="Equipamentos utilizados">${devices.map(([d, label]) => `<button type="button" data-action="prep-device" data-id="${d}" aria-pressed="${selected.includes(d)}">${icon(d === 'oven' ? 'oven' : d === 'stove' ? 'flame' : 'box')} ${label}<span aria-hidden="true">✓</span></button>`).join('')}<button type="button" data-action="prep-none" aria-pressed="${rec?.energy.kind === 'none'}">${icon('close')} Nenhum equipamento<span aria-hidden="true">✓</span></button></div><input name="noHeating" type="checkbox" hidden ${rec?.energy.kind === 'none' ? 'checked' : ''}><div id="equipment-rows">${uses.map((u) => compactEquipmentRow(c, u)).join('')}</div><p class="small-note muted">Selecione mais de um quando precisar. Cada aparelho tem seu próprio tempo.</p></section><section><h3>3. Outros custos deste preparo?</h3>${choices(
    c,
    'extraKinds',
    [
      ['packaging', 'Embalagem'],
      ['molds', 'Forminhas'],
      ['paper', 'Papel-manteiga'],
      ['cleaning', 'Limpeza'],
      ['water', 'Água'],
      ['other', 'Outro custo'],
      ['none', 'Nenhum'],
    ],
    rec?.extraKinds || (rec?.extra > 0 ? 'other' : rec?.extraComplete ? 'none' : ''),
  )}<div data-extra-fields ${rec?.extra > 0 ? '' : 'hidden'}><details><summary>Reaproveitar embalagem ou insumo cadastrado</summary><p>Use o ingrediente na primeira etapa, com quantidade e referência de preço. Não repita o valor nos custos abaixo.</p>${c.select('Insumo cadastrado', 'materialIngredientId', [['', 'Selecione'], ...(c.state.data.ingredient || []).map((i) => [i.id, `${i.name} · ${i.unit}`])])}${c.button('Adicionar nos ingredientes', 'prep-material', '', 'small ghost')}</details>${c.field('Descrição do custo por fornada', 'extraDescription', rec?.extraDescription || '', 'text', 'maxlength="250"')}<div data-water-mode hidden>${c.select('Como quer informar a água?', 'waterMode', [['manual','Sei o valor por receita'],['estimate','Me ajude a calcular']], rec?.waterEstimate ? 'estimate' : 'manual')}</div><div data-water-estimate hidden>${c.field('Consumo por receita (L)', 'waterLiters', rec?.waterEstimate?.litersMilli == null ? '' : rec.waterEstimate.litersMilli / 1000, 'number', 'min="0" max="1000000" step="0.001"')}${c.field('Tarifa marginal da conta (R$/m³)', 'waterTariff', rec?.waterEstimate?.tariff == null ? '' : rec.waterEstimate.tariff / 100, 'number', 'min="0" step="0.01"')}${c.field('Origem da tarifa', 'waterSource', rec?.waterEstimate?.source || '', 'text', 'maxlength="250" placeholder="Conta da concessionária"')}${c.field('Data da tarifa', 'waterDate', rec?.waterEstimate?.date || '', 'date')}<small>Use a tarifa variável aplicável, sem a parcela fixa da conta. O cálculo é estimado e substitui o valor manual da água.</small></div><div data-extra-manual>${c.field('Valor adicional por fornada (R$)', 'extra', rec?.waterEstimate || rec?.extra == null ? '' : rec.extra / 100, 'number', 'min="0" step="0.01"')}</div><small>Informe apenas custos adicionais por receita, sem repetir ingredientes, embalagens ou contas mensais. Se não souber quanto custa a água, deixe o valor em branco.</small></div><div data-extra-confirm>${c.check('Conferi os custos adicionais sem repetir ingredientes', 'extraComplete', rec?.extraComplete)}</div><details><summary>Trabalho já incluído nos custos</summary>${c.field('Trabalho já incluído nos extras (R$)', 'includedLabor', w.includedLabor == null ? (rec ? '' : 0) : w.includedLabor / 100, 'number', 'min="0" step="0.01"')}<small>Informe apenas quando já incluiu remuneração no valor adicional.</small></details></section><details><summary>Modo de preparo · opcional</summary><label>Como você prepara?<textarea name="instructions" maxlength="5000" rows="3">${c.h(rec?.instructions || '')}</textarea></label></details></div>`;
}
export function syncPreparation(form, c) {
  if (!form?.matches('[data-form=guided-recipe]')) return;
  const toggle = (selector, show) =>
    form.querySelectorAll(selector).forEach((n) => (n.hidden = !show));
  for (const row of form.querySelectorAll('[data-equipment-row][data-minimal]')) {
    row.dataset.version = v(row, 'equipmentVersion') || row.dataset.version;
    if (row.dataset.edited === 'true') row.querySelector('[name=equipmentEdited]').value = 'true';
    if (v(row, 'equipmentEdited') === 'true') row.dataset.edited = 'true';
    const power = v(row, 'powerSource'),
      kind = power === 'electric' ? 'electric' : power === 'gas' ? v(row, 'fuelKind') : 'unknown';
    row.querySelector('[name=energyKind]').value = kind;
    row.querySelector('[data-fuel]').hidden = power !== 'gas';
    const mode = v(row, 'estimateMode');
    row.querySelector('[data-profile-panel]').hidden = mode !== 'profile';
    row.querySelector('[data-equipment-config]').hidden = mode !== 'manual';
    row.querySelector('[data-tariff]').hidden = mode === 'later' || kind === 'unknown';
    row.querySelector('[data-bottle]').hidden = kind !== 'bottled_lpg';
    row.querySelector('[data-unit-price]').hidden = kind === 'bottled_lpg';
    const profiles = (c.state.me.energyProfiles || []).filter(
      (p) => p.device === v(row, 'device') && p.kind === kind,
    );
    const select = row.querySelector('[name=profileId]');
    const previous = select.value;
    select.innerHTML = profiles.length
      ? profiles.map((p) => `<option value="${c.h(p.id)}">${c.h(p.label)}</option>`).join('')
      : '<option value="">Sem referência compatível · use seus dados ou complete depois</option>';
    if (profiles.some((p) => p.id === previous)) select.value = previous;
    const p = profiles.find((p) => p.id === select.value);
    row.querySelector('[data-profile-source]').innerHTML = p
      ? `<p>${c.h(p.label)} · ${c.h(p.rateMilli / 1000)} ${kind === 'electric' ? 'kWh/h' : 'kg/h'}</p><p>${c.h(p.limitation)}</p><p>Versão ${c.h(p.version)} · consultado em ${c.h(p.verifiedAt)}. <a href="${c.h(p.url)}" target="_blank" rel="noopener noreferrer">Fonte técnica</a></p><p>Tempo ligado × consumo do perfil × tarifa informada × parcela do ciclo. Nenhum preço atual é presumido.</p>`
      : 'Não há consumo verificado para essa combinação. Usaremos seus dados ou manteremos o componente incompleto.';
    if (row.dataset.kind !== kind) {
      const prior = (c.state.data.equipment || []).find(
        (e) =>
          e.kind === kind &&
          (kind === 'bottled_lpg' ? e.bottleMassMilli && e.bottlePrice : e.unitPrice),
      );
      for (const [name, val] of Object.entries({
        unitPrice: prior?.unitPrice == null ? '' : prior.unitPrice / 100,
        bottlePrice: prior?.bottlePrice == null ? '' : prior.bottlePrice / 100,
        bottleMass: prior?.bottleMassMilli == null ? '' : prior.bottleMassMilli / 1000,
        tariffSource: prior?.tariffSource || prior?.evidence || '',
        tariffDate: prior?.tariffDate || prior?.updatedAt || '',
      }))
        row.querySelector(`[name=${name}]`).value = val;
      row.dataset.kind = kind;
    }
    row.querySelector('[data-time-note]').textContent =
      v(row, 'timeOrigin') === 'estimated'
        ? 'Tempo estimado por você a partir do trabalho ativo. Confira o tempo ligado.'
        : '';
    for (const b of row.querySelectorAll('[data-action=prep-choice]'))
      b.setAttribute('aria-pressed', String(v(row, b.dataset.field) === b.dataset.value));
  }
  const none = form.elements.noHeating.checked;
  if (none) form.querySelector('#equipment-rows').innerHTML = '';
  for (const b of form.querySelectorAll('[data-action=prep-device]'))
    b.setAttribute(
      'aria-pressed',
      String(
        [...form.querySelectorAll('[data-equipment-row] [name=device]')].some(
          (n) => n.value === b.dataset.id,
        ),
      ),
    );
  form.querySelector('[data-action=prep-none]')?.setAttribute('aria-pressed', String(none));
  const extras = form.elements.extraKinds?.value || '';
  toggle('[data-extra-fields]', !!extras && extras !== 'none');
  const hasOutput = !!form.elements.outputUnit?.value;
  toggle('[data-output-amount]', hasOutput);
  if (form.elements.outputAmount) form.elements.outputAmount.required = hasOutput;
  const waterOnly = extras === 'water';
  const waterEstimated = waterOnly && form.elements.waterMode?.value === 'estimate';
  toggle('[data-water-mode]', waterOnly);
  toggle('[data-water-estimate]', waterEstimated);
  toggle('[data-extra-manual]', !waterEstimated);
  toggle('[data-extra-confirm]', !!extras && extras !== 'none');
  for (const b of form.querySelectorAll('[data-field=extraKinds]'))
    b.setAttribute('aria-pressed', String(extras.split(',').includes(b.dataset.value)));
  const mode = form.elements.hourMode?.value;
  toggle('[data-hour-direct]', mode === 'direct');
  toggle('[data-hour-monthly]', mode === 'monthly');
  toggle('[data-hour-hours]', ['monthly', 'minimum'].includes(mode));
  toggle('[data-hour-minimum]', mode === 'minimum');
  const save = form.querySelector('[data-action=prep-save-hour]');
  if (save) save.hidden = mode === 'later';
  for (const b of form.querySelectorAll('[data-field=hourMode]'))
    b.setAttribute('aria-pressed', String(mode === b.dataset.value));
  for (const b of form.querySelectorAll('[data-action=prep-number]')) {
    const scope = b.closest('[data-equipment-row]') || form;
    b.setAttribute(
      'aria-pressed',
      String(
        Number(v(scope, b.dataset.field)) === Number(b.dataset.value) &&
          v(scope, b.dataset.field) !== '',
      ),
    );
  }
  refreshNumbers(form);
}
export function equipmentInput(row, c) {
  const num = (name, scale = 1) => scaledInteger(v(row, name), scale);
  const id = v(row, 'equipmentId');
  const config = {
    device: v(row, 'device'),
    name:
      v(row, 'equipmentName') ||
      devices.find(([d]) => d === v(row, 'device'))?.[1] ||
      'Equipamento',
    kind: v(row, 'energyKind'),
    mode: v(row, 'estimateMode'),
    profileId: v(row, 'profileId'),
    rateMilli: num('rate', 1000),
    unitPrice: num('unitPrice', 100),
    bottleMassMilli: num('bottleMass', 1000),
    bottlePrice: num('bottlePrice', 100),
    evidence: v(row, 'equipmentEvidence'),
    tariffSource: v(row, 'tariffSource'),
    tariffDate: v(row, 'tariffDate'),
    measured: row.querySelector('[name=measured]').checked,
  };
  // Opening the form is read-only. Only an explicit configuration edit updates a reused device.
  return {
    equipmentId: id || undefined,
    version: Number(row.dataset.version) || undefined,
    configuration: !id || row.dataset.edited === 'true' ? config : undefined,
    updateConfiguration: !!id && row.dataset.edited === 'true',
    useStoredSnapshot: v(row, 'equipmentSnapshot') === 'true',
    minutes: num('equipmentMinutes'),
    preheatMinutes: num('preheatMinutes'),
    sharePercent: v(row, 'sharedParts') ? 100 : num('sharePercent'),
    sharedParts: num('sharedParts'),
    sharedPosition: num('sharedPosition'),
    shareEvidence: v(row, 'shareEvidence'),
    timeOrigin: v(row, 'timeOrigin'),
  };
}
