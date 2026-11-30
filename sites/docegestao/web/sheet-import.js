let bundle = null,
  preview = null,
  scope = '',
  busy = false;
const scopeOf = (c) => `${c.state.me.tenant.id}:${c.state.me.user.id}`;
function bind(c) {
  const id = scopeOf(c);
  if (scope !== id) {
    scope = id;
    bundle = null;
    preview = null;
  }
  return id;
}
export function sheetImportPage(c) {
  bind(c);
  if (!['owner', 'manager'].includes(c.state.me.role))
    return '<p>Seu perfil não permite importar dados da empresa.</p>';
  return `<div class="page-title"><div><h1>Trazer meus dados</h1><p>Cadastros aproveitados. Você confere o que ainda precisa de informação.</p></div><a class="button ghost" href="#settings">Voltar</a></div><section class="card"><h2>Importar dados analisados</h2><p>O arquivo preparado após analisar sua planilha guarda a origem de cada informação. A planilha original continua intacta.</p><label>Arquivo de importação · até 250 KB<input type="file" id="sheet-import-file" accept=".json,application/json"></label><p class="muted">Cria produtos, ingredientes e fichas para revisar. Não registra compra, recebimento, produção, saldo físico ou pagamento. Preços dos insumos só entram nos custos após sua conferência.</p><div id="sheet-import-preview" role="status"></div></section><section class="card"><div class="section-head"><h2>Dados que você já trouxe</h2><button type="button" data-action="sheet-refresh">Atualizar lista</button></div><div id="sheet-import-history" aria-live="polite">Use Atualizar lista para conferir os dados importados.</div></section>`;
}
export async function inspectSheetFile(file, c) {
  const id = bind(c);
  bundle = null;
  preview = null;
  if (!file || file.size > 250000) throw Error('Escolha o arquivo preparado, até 250 KB.');
  const candidate = JSON.parse(await file.text());
  const result = await c.api('/imports/spreadsheet/preview', candidate);
  if (c.currentScope() !== id) throw Error('A empresa mudou. Escolha o arquivo novamente.');
  bundle = candidate;
  preview = result;
  const target = document.querySelector('#sheet-import-preview');
  if (!target) return;
  target.innerHTML = `<h3>${c.h(result.source.title)}</h3><p>${result.counts.ingredients} ingredientes · ${result.counts.products} produtos · ${result.counts.drafts} fichas para conferir · ${result.counts.prices} referências de preço</p><p>Destino: <strong>${c.h(c.state.me.tenant.name)}</strong>. Cadastros existentes preservados.</p><details><summary>O que precisa conferir</summary><ul>${result.warnings.map((w) => `<li>${c.h(w)}</li>`).join('')}</ul></details>${result.conflicts.map((w) => `<p class="notice">${c.h(w)}</p>`).join('')}${result.alreadyImported ? '<p>Esta versão já foi importada. Nenhum dado será duplicado.</p>' : `<label class="check"><input type="checkbox" id="sheet-import-reviewed">Conferi o destino e quero importar estes cadastros e rascunhos</label><button type="button" class="primary" data-action="sheet-commit" ${result.conflicts.length ? 'disabled' : ''}>Importar nesta empresa</button>`}`;
}

function averageReferences(r, c) {
  const items = r.averages || [];
  return (
    '<details><summary>Média ponderada do saldo declarado · ' +
    items.filter((p) => !p.referenceId).length +
    ' para conferir</summary><p>Custos correspondentes aos saldos somados, divididos pela quantidade total. Confira os saldos da fonte; isso não cria lote nem confirma validade.</p>' +
    items
      .map(
        (p) =>
          `<div class="explanation-box" data-sheet-price="${c.h(p.key)}"><strong>${c.h(p.ingredientName)}</strong><p>${p.amount / 1000} ${c.h(p.unit)} em saldo declarado · custo correspondente: ${c.cash(p.total)}</p><small>${c.h(p.sourceRange)}</small>${p.referenceId ? '<p>Média ponderada conferida como referência. Estoque físico continua separado.</p>' : `<label class="check"><input type="checkbox" data-price-reviewed>Conferi saldos, equivalência e custos</label><button type="button" class="small" data-action="sheet-price" data-id="${c.h(r.id)}" data-version="${r.version}" data-price="${c.h(p.key)}">Usar média ponderada como referência</button>`}</div>`,
      )
      .join('') +
    '</details>'
  );
}
export async function refreshSheetHistory(c) {
  const id = bind(c),
    items = await c.api('/imports/spreadsheet');
  if (c.currentScope() !== id) return;
  const target = document.querySelector('#sheet-import-history');
  if (!target) return;
  target.innerHTML = items.length
    ? items
        .map(
          (r) =>
            `<article><h3>${c.h(r.source.title)}</h3><p>${r.counts.ingredients} ingredientes · ${r.counts.products} produtos · ${r.drafts.length} fichas</p><p class="muted">Dados capturados em ${c.h(r.source.capturedAt.slice(0, 10))}. Data das compras não informada.</p><a href="${c.h(r.source.url)}" target="_blank" rel="noopener noreferrer">Consultar planilha de origem</a><details><summary>Fichas para conferir</summary>${r.drafts.map((d) => `<p>${c.h(d.name)} <button type="button" class="small ghost" data-action="resume-draft" data-id="${c.h(d.key)}">Revisar na receita</button></p>`).join('')}</details>${averageReferences(r, c)}<details><summary>Origens dos preços · ${r.prices.length} referências</summary><p>Confira embalagem, unidade e valor. A data de conferência não será tratada como data de compra.</p>${r.prices.map((p) => `<div class="explanation-box" data-sheet-price="${c.h(p.key)}"><strong>${c.h(p.ingredientName)}</strong><p>${c.h(p.supplier)} · ${p.amount / 1000} ${c.h(p.unit || c.state.data.ingredient.find((i) => i.id === p.ingredientId)?.unit || '')} por ${c.cash(p.total)}</p><small>${c.h(p.sourceRange)}</small>${r.averages?.some((a) => a.ingredientId === p.ingredientId) ? '<p>Use a média ponderada acima para este ingrediente. Esta linha preserva o preço da compra, sem presumir que seja o custo médio.</p>' : p.referenceId ? '<p>Referência conferida. Não registra compra ou estoque.</p>' : `<label class="check"><input type="checkbox" data-price-reviewed>Conferi quantidade e valor</label><button type="button" class="small" data-action="sheet-price" data-id="${c.h(r.id)}" data-version="${r.version}" data-price="${c.h(p.key)}">Usar como referência de custo</button>`}</div>`).join('')}</details><details><summary>Saldos e orientações · precisam de revisão</summary><ul>${r.observations.map((w) => `<li>${c.h(w)}</li>`).join('')}</ul></details><details><summary>Divergências encontradas</summary><ul>${r.warnings.map((w) => `<li>${c.h(w)}</li>`).join('')}</ul></details></article>`,
        )
        .join('')
    : '<p>Nenhuma planilha importada nesta empresa.</p>';
}
export async function sheetAction(action, node, c) {
  if (!action.startsWith('sheet-')) return false;
  if (busy) return true;
  busy = true;
  node.disabled = true;
  try {
    bind(c);
    if (action === 'sheet-refresh') await refreshSheetHistory(c);
    if (action === 'sheet-commit') {
      if (!bundle || !preview || !document.querySelector('#sheet-import-reviewed')?.checked)
        throw Error('Confira a prévia e marque a confirmação.');
      await c.api('/imports/spreadsheet', {
        bundle,
        previewToken: preview.previewToken,
        reviewed: true,
        expectedTenantId: c.state.me.tenant.id,
        expectedUserId: c.state.me.user.id,
      });
      bundle = null;
      preview = null;
      await c.refresh();
      await refreshSheetHistory(c);
    }
    if (action === 'sheet-price') {
      if (!node.closest('[data-sheet-price]')?.querySelector('[data-price-reviewed]')?.checked)
        throw Error('Confira a quantidade e o valor antes de usar.');
      await c.api(`/imports/spreadsheet/${node.dataset.id}/price`, {
        version: Number(node.dataset.version),
        priceKey: node.dataset.price,
        reviewed: true,
        expectedTenantId: c.state.me.tenant.id,
        expectedUserId: c.state.me.user.id,
      });
      await c.refresh();
      await refreshSheetHistory(c);
    }
    return true;
  } finally {
    busy = false;
    if (node.isConnected) node.disabled = false;
  }
}
export function importedDrafts(c) {
  const items = (c.state.drafts || []).filter(
    (d) => d.status === 'active' && d.key.startsWith('sheet-'),
  );
  if (!items.length) return '';
  return `<section class="card"><h2>Da sua planilha para suas receitas</h2><p>As fichas estão salvas. Confira ingredientes, rendimento e diferenças antes de usar na produção.</p><details><summary>${items.length} fichas para conferir</summary>${items.map((d) => `<p>${c.h(d.data.values.find((v) => v.name === 'name')?.value || 'Ficha importada')} ${c.button('Revisar receita', 'resume-draft', d.key, 'small ghost')}</p>`).join('')}</details><a href="#import-sheet">Ver origens, referências e pendências</a></section>`;
}
