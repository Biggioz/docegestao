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

test('GAST-ADAPT-001: cost suggestions open the existing form without inventing a value', async () => {
  for (const prefix of ['../web/', '../sites/docegestao/web/']) {
    const { suggestedCosts, renderCostForm, costKinds } = await import(prefix + 'finance-planning.js');
    const active = [{ name: ' Energia ELETRICA ', facts: { kind: 'energy' } }];
    assert.ok(!suggestedCosts(active).some((x) => x.id === 'electricity'));
    assert.ok(suggestedCosts(active).some((x) => x.id === 'gas'));
    assert.ok(suggestedCosts([]).some((x) => x.id === 'water-bill'));
    assert.ok(suggestedCosts([]).every((x) => costKinds.some(([kind]) => kind === x.kind)));
    const calls = {};
    const c = {
      state: { data: { product: [] } },
      field: (label, name, value) => { calls[name] = value; return ''; },
      select: (label, name, options, value) => { calls[name] = value; return ''; },
      formStart: (kind) => '<form data-form="' + kind + '">',
      formEnd: () => '</form>',
    };
    assert.match(renderCostForm(null, 'gas', c), /data-form="financial-cost"/);
    assert.equal(calls.name, 'Gás');
    assert.equal(calls.kind, 'energy');
    assert.equal(calls.amount, '');
    assert.equal(calls.includedInRecipe, 'unknown');
    renderCostForm(null, 'other', c);
    assert.equal(calls.name, '');
    assert.equal(calls.kind, 'other');
    renderCostForm({name:'Conta existente', amount:0, facts:{kind:'water',frequency:'monthly',behavior:'unknown',scope:'shared',includedInRecipe:'unknown'},source:{}}, 'gas', c);
    assert.equal(calls.name, 'Conta existente');
    assert.equal(calls.amount, 0);
    assert.equal(calls.kind, 'water');
    const source = read(prefix + 'finance-planning.js');
    assert.ok(source.includes("x.amount == null ? 'Valor a definir' : cash(x.amount)"));
    assert.ok(source.includes("renderCostSelection(c)"));
  }
  assert.equal(read('../web/finance-planning.js'), read('../sites/docegestao/web/finance-planning.js'));
});

test('GAST-ADAPT-001: selection starts empty, removes unavailable/duplicate IDs and does not register facts', async () => {
  for (const prefix of ['../web/', '../sites/docegestao/web/']) {
    const { pendingCostSelection, renderCostSelection } = await import(prefix + 'finance-planning.js');
    const active = [{name:'Energia elétrica',facts:{kind:'energy'},status:'active'}];
    const archived = [{name:'Gás',facts:{kind:'energy'},status:'archived'}];
    assert.deepEqual(pendingCostSelection(['gas','electricity','gas','invalid','water-bill'], [...active,...archived]), ['gas','water-bill']);
    assert.deepEqual(pendingCostSelection([], active), []);
    const html = renderCostSelection({
      state:{data:{'financial-cost':active}},
      button:(label,action)=>'<button type="button" data-action="'+action+'">'+label+'</button>',
      h:String,
    });
    assert.match(html, /type="checkbox" value="gas"/);
    assert.doesNotMatch(html, /value="electricity"|checked|\/finance\/costs/);
    assert.match(html, /data-action="financial-cost-choose"/);
    const app = read(prefix + 'app.js');
    assert.ok(app.includes('submittedContext.costScope !== costSelectionScope()'));
    assert.ok(app.includes('openCostSelectionQueue(submittedContext.costQueue, submittedContext.costScope)'));
    assert.ok(app.includes('if (!confirmCostQueueClose())'));
    assert.ok(app.includes('Gasto salvo. Não foi possível atualizar a lista'));
  }
  assert.equal(read('../web/finance-planning.js'), read('../sites/docegestao/web/finance-planning.js'));
  assert.equal(read('../web/finance-visual.js'), read('../sites/docegestao/web/finance-visual.js'));
});

test('DIR-UX-INTERACT-001: ranked costs reconcile to engine total and unknown remains unknown', async () => {
  for (const prefix of ['../web/', '../sites/docegestao/web/']) {
    const { rankedKnownCostRows } = await import(prefix + 'details.js');
    const rows = [{label:'Farinha',cost:10},{label:'Chocolate',cost:160},{label:'Gás',cost:null},{label:'Açúcar',cost:0}];
    const rank = rankedKnownCostRows(rows, 170);
    assert.deepEqual(rank.map(x => x.label), ['Chocolate','Farinha','Açúcar','Gás']);
    assert.deepEqual(rank.map(x => x.shareTenths), [941,59,0,null]);
    assert.equal(rankedKnownCostRows(rows, 171), null);
    assert.equal(rankedKnownCostRows(rows, 0), null);
    assert.equal(rankedKnownCostRows([{label:'Inválido',cost:-1}],1), null);
    assert.equal(rows[0].label, 'Farinha');
  }
  assert.equal(read('../web/details.js'), read('../sites/docegestao/web/details.js'));
});

test('GAST-ADAPT-001: recipe form sends monetary inputs in cents; unknown and confirmed zero remain distinct', async () => {
  const OriginalFormData = globalThis.FormData;
  try {
    for (const prefix of ['../web/', '../sites/docegestao/web/']) {
      const { kitchenInput } = await import(prefix + 'kitchen.js');
      const fields = new Map();
      globalThis.FormData = class {
        *[Symbol.iterator]() { yield* fields; }
      };
      const form = {elements: [], querySelectorAll: () => []};
      const input = (values) => {
        fields.clear();
        for (const [key, value] of Object.entries(values)) fields.set(key, value);
        return kitchenInput(form, {});
      };
      const known = input({extraKinds:'water,cleaning', extra:'12.34', includedLabor:'1.50', extraComplete:'on'});
      assert.equal(known.extra, 1234);
      assert.equal(known.includedLabor, 150);
      assert.equal(known.extraComplete, true);
      const unknown = input({extraKinds:'water', extra:'', includedLabor:''});
      assert.equal(unknown.extra, null);
      assert.equal(unknown.includedLabor, null);
      assert.equal(unknown.extraComplete, false);
      const zero = input({extraKinds:'none', extra:'', includedLabor:'0'});
      assert.equal(zero.extra, 0);
      assert.equal(zero.extraComplete, true);
      const hidden = input({extraKinds:'', extra:'15', extraComplete:'on'});
      assert.equal(hidden.extra, null);
      assert.equal(hidden.extraComplete, false);
      assert.ok(read(prefix + 'preparation.js').includes("['water', 'Água']"));
      assert.ok(read(prefix + 'app.js').includes("if (wasNone || !values.size) form.elements.extra.value = '';"));
    }
  } finally {
    globalThis.FormData = OriginalFormData;
  }
  for (const file of ['guided.js','kitchen.js','preparation.js']) {
    assert.equal(read('../web/' + file), read('../sites/docegestao/web/' + file));
  }
});

test('REC-MULTI-001 e GAST-ADAPT-001: saída física e água estimada não substituem unidades comerciais nem duplicam extras', async () => {
  const OriginalFormData = globalThis.FormData;
  try {
    for (const prefix of ['../web/', '../sites/docegestao/web/']) {
      const { kitchenInput } = await import(prefix + 'kitchen.js');
      globalThis.FormData = class {
        *[Symbol.iterator]() { yield* Object.entries({yield:'20',outputUnit:'g',outputAmount:'1200',extraKinds:'water',waterMode:'estimate',waterLiters:'15',waterTariff:'20',waterSource:'Conta fictícia',waterDate:'2026-11-01',extra:'99',extraComplete:'on'}); }
      };
      const result = kitchenInput({elements:[],querySelectorAll:()=>[]},{});
      assert.equal(result.yield,20);
      assert.deepEqual(result.physicalOutput,{unit:'g',amount:1200000});
      assert.equal(result.extra,null);
      assert.equal(result.waterEstimate.litersMilli,15000);
      assert.equal(result.waterEstimate.tariff,2000);
      assert.equal(result.waterEstimate.source,'Conta fictícia');
      assert.ok(read(prefix+'guided.js').includes("label: 'Rendimento'"));
    }
  } finally { globalThis.FormData = OriginalFormData; }
});

test('REC-MULTI-001: cinco etapas, formatos simulados e rascunho usam o mesmo formulário', async () => {
  for(const prefix of ['../web/','../sites/docegestao/web/']){
    const {guidedFlow,portionLine}=await import(prefix+'guided.js');
    const {numericSpec}=await import(prefix+'number-inputs.js');
    const c={state:{data:{recipe:[],product:[],ingredient:[],equipment:[]},me:{}},get:()=>undefined,h:String,
      field:(label,name)=>'<input name="'+name+'">',select:(label,name)=>'<select name="'+name+'"></select>',check:()=>'',button:(label,action)=>'<button data-action="'+action+'">'+label+'</button>',cash:String,
      wizardForm:(kind,steps)=>steps.map(x=>x.label).join('|')};
    const flow=guidedFlow(c);
    assert.equal(flow.content,'Ingredientes|Preparo e custos|Rendimento|Produtos|Resultado');
    assert.match(portionLine(c),/data-portion-line/);
    assert.match(portionLine(c),/portionAmount/);
    assert.equal(numericSpec('Quantidade pronta','outputAmount','0.001').unit,'');
    const app=read(prefix+'app.js');
    assert.ok(app.includes('portion: () => portionLine'));
    assert.ok(app.includes("case 'add-portion-line':"));
    assert.ok(read(prefix+'draft-model.js').includes("'equipment', 'portion'"));
  }
  for(const file of ['guided.js','kitchen.js','preparation.js','number-inputs.js','draft-model.js'])
    assert.equal(read('../web/'+file),read('../sites/docegestao/web/'+file));
});
