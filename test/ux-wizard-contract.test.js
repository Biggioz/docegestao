import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

test('UX-TEST-001: guided fieldsets have matching accessible heading references in both frontends', () => {
  for (const path of ['../web/app.js', '../sites/docegestao/web/app.js']) {
    const source = read(path);
    assert.ok(source.includes('aria-labelledby="wizard-step-title-${i}"'));
    assert.ok(source.includes('id="wizard-step-title-${i}" tabindex="-1"'));
  }
});

test('UX-TEST-001: local and Sites share the mobile wizard styles', () => {
  const local = read('../web/refresh.css');
  const cloud = read('../sites/docegestao/web/refresh.css');
  const marker = '/* UX-TEST-001 — guided forms:';
  assert.ok(local.includes(marker));
  assert.ok(cloud.includes(marker));
  const rules = local.slice(local.indexOf(marker));
  assert.equal(rules, cloud.slice(cloud.indexOf(marker)));
  assert.ok(rules.includes('.wizard-step h3:focus-visible'));
  assert.ok(rules.includes('.wizard-footer > .actions > button.primary:not([hidden])'));
  assert.ok(rules.includes('min-height: 44px'));
});

test('UX-07: production and receipt do not promise a saved draft when closing', () => {
  for (const prefix of ['../web/', '../sites/docegestao/web/']) {
    const source = read(prefix + 'app.js');
    const draftModel = read(prefix + 'draft-model.js');
    const kinds = draftModel.match(/export const draftKinds = \[([^\]]*)\]/)?.[1];
    assert.ok(kinds);
    assert.ok(!kinds.includes("'produce'") && !kinds.includes("'receive'"));
    assert.ok(source.includes('Se fechar, será preciso preencher novamente.'));
    assert.ok(source.includes("confirm('Fechar sem registrar? O preenchimento desta tela não ficará salvo.')"));
    const back = source.slice(source.indexOf("case 'wizard-back':"), source.indexOf("case 'discard-draft':"));
    assert.match(back, /else if \(!draftKinds\.includes\(form\.dataset\.form\)\) \{\s*if \(confirmUnsavedWizardClose\(form\)\) dialog\.close\(\);\s*\} else \{/);
    const close = source.slice(source.indexOf("case 'close':"), source.indexOf("case 'menu':"));
    assert.match(close, /if \(form && !draftKinds\.includes\(form\.dataset\.form\)\) \{\s*if \(confirmUnsavedWizardClose\(form\)\) dialog\.close\(\);\s*break;/);
    const cancel = source.slice(source.indexOf("dialog.addEventListener('cancel'"), source.indexOf("dialog.addEventListener('close'"));
    assert.match(cancel, /if \(form && !draftKinds\.includes\(form\.dataset\.form\)\) \{\s*if \(!confirmUnsavedWizardClose\(form\)\) ev\.preventDefault\(\);\s*return;/);
  }
});

test('UX-06: order can start before any customer is registered; archived-only catalog blocks only new orders', async () => {
  for (const prefix of ['../web/', '../sites/docegestao/web/']) {
    const { orderFlow } = await import(prefix + 'flows.js');
    const product = { id: 'p1', name: 'Brownie', price: 1000 };
    const customer = { id: 'c1', name: 'Cliente fictício' };
    const order = { id: 'o1', version: 1, customerId: 'c1', items: [{ productId: 'p1', price: 1000, quantity: 1 }] };
    const context = (products, customers) => ({
      state: { data: { product: products, customer: customers } },
      get: (kind, id) => kind === 'order' && id === order.id ? order : undefined,
      button: (label, action) => '<button data-action="' + action + '">' + label + '</button>',
      wizardForm: (kind, steps) => kind + ' ' + steps.map((s) => s.content).join(' '),
      select: (label, name, options, value) => label + ' ' + name + ' ' + JSON.stringify(options) + ' ' + (value || ''),
      field: (label) => label,
      orderLine: () => 'ITEM',
      dateInput: () => '',
      h: (v) => String(v ?? ''),
    });
    const fresh = orderFlow(context([product], []));
    assert.match(fresh.content, /Cadastrar meu primeiro cliente aqui/);
    assert.match(fresh.content, /class="inline-create" open/);
    assert.match(fresh.content, /Selecione ou cadastre um cliente/);
    assert.match(fresh.content, /data-action="quick-customer"/);
    const empty = orderFlow(context([], []));
    assert.match(empty.content, /data-action="product"/);
    assert.doesNotMatch(empty.content, /data-action="customer"/);
    const archived = { ...product, catalogStatus: 'archived' };
    assert.match(orderFlow(context([archived], [customer])).content, /data-action="product"/);
    assert.match(orderFlow(context([archived], [customer]), 'o1').title, /Revisar encomenda/);
  }
});

test('UX-02 and UX-06: ambiguous purchase classification and catalog price contracts match across frontends', () => {
  for (const prefix of ['../web/', '../sites/docegestao/web/']) {
    const source = read(prefix + 'app.js');
    assert.ok(source.includes("['', 'Escolha como usar este item']"));
    assert.ok(source.includes("const category = ['ingredient', 'packaging', 'expense', 'personal'].includes(l.category) ? l.category : '';"));
    assert.ok(source.includes("for (const row of form.querySelectorAll('[data-purchase-line]')) syncPurchaseCategory(row);"));
    assert.ok(source.includes("syncPurchaseCategory(el.closest('[data-purchase-line]'));"));
    assert.ok(source.includes("p.price == null ? 'preço a definir' : cash(p.price)"));
    assert.ok(source.includes("price = item.price ?? get('product', productId)?.price;"));
    assert.ok(source.includes("if (!state.data.customer.some((c) => c.id === customer.id)) state.data.customer.unshift(customer);"));
    assert.match(source, /delete b\.dataset\.key;\s*b\.closest\('details'\)\.open = false;\s*select\.focus\(\);\s*stashDraft\(\);/);
  }
  assert.equal(read('../web/flows.js'), read('../sites/docegestao/web/flows.js'));
});
