import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { database, repository, transaction } from '../src/db.js';
import { saveComposition, currentComposition } from '../src/recipe-links.js';
test('vínculos aditivos preservam receita, rejeitam conflito e isolam empresas', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-multi-'));
  const db = database(dir);
  try {
    for (const id of ['a', 'b']) db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run(id,id);
    const ctx = { tenantId: 'a', userId: 'test' }, r = repository(db,ctx);
    const p = r.create('product',{name:'Brownie'});
    const rec = r.create('recipe',{productId:p.id, yield:20});
    const body = { productVersion:p.version, components:[{recipeId:rec.id, recipeVersion:rec.version, amount:1000, unit:'un'}] };
    const first = transaction(db,()=>saveComposition(db,ctx,p.id,body));
    assert.equal(currentComposition(r,p.id).id, first.id);
    assert.deepEqual(r.get('recipe',rec.id),rec);
    assert.throws(()=>transaction(db,()=>saveComposition(db,ctx,p.id,body)),/composição mudou/);
    assert.throws(()=>transaction(db,()=>saveComposition(db,{tenantId:'b'},p.id,body)),/não encontrado/);
    assert.throws(()=>transaction(db,()=>saveComposition(db,ctx,p.id,{...body,expectedCompositionId:first.id,components:[{...body.components[0],unit:'g'}]})),/rendimento/);
    assert.equal(r.list('product-composition').length,1);
    assert.equal(r.list('lot').length,0);
    assert.equal(r.list('payment').length,0);
  } finally { db.close(); fs.rmSync(dir,{recursive:true,force:true}); }
});

test('rendimento físico e estimativa de água preservam unidades e origem; custo não duplica', async () => {
  const {recipePhysicalOutput,recipeWaterEstimate} = await import('../src/guided.js');
  assert.deepEqual(recipePhysicalOutput({unit:'g',amount:1200000}),{unit:'g',amount:1200000});
  assert.deepEqual(recipePhysicalOutput({unit:'ml',amount:250000}),{unit:'ml',amount:250000});
  assert.equal(recipePhysicalOutput(null),null);
  assert.throws(()=>recipePhysicalOutput({unit:'un',amount:1}));
  assert.throws(()=>recipePhysicalOutput({unit:'g',amount:0}));
  const raw={litersMilli:15000,tariff:2000,source:'Conta fictícia',date:'2026-11-01'};
  const w=recipeWaterEstimate(raw,'water',null);
  assert.equal(w.cost,30);
  assert.equal(w.state,'ESTIMADO');
  assert.equal(recipeWaterEstimate({...raw,source:''},'water',null).cost,null);
  assert.equal(recipeWaterEstimate({...raw,litersMilli:0},'water',null).cost,0);
  assert.throws(()=>recipeWaterEstimate(raw,'water',30),/único custo adicional/);
  assert.throws(()=>recipeWaterEstimate(raw,'water,cleaning',null),/único custo adicional/);
});

test('rascunho aceita campos novos de rendimento e água e mantém isolamento', async () => {
  const {saveDraft,getDraft} = await import('../src/drafts.js');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rec-draft-'));
  const db=database(dir);
  try {
    for(const id of ['a','b']) db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run(id,id);
    db.prepare('INSERT INTO users(id,email,name,password,created_at) VALUES(?,?,?,?,?)').run('test','test@example.invalid','Teste','unused','2026-11-01');
    db.prepare('INSERT INTO memberships(tenant_id,user_id,role) VALUES(?,?,?)').run('a','test','owner');
    const ctx={tenantId:'a',userId:'test'};
    const values=Object.entries({yield:'20',outputUnit:'g',outputAmount:'1200',extraKinds:'water',waterMode:'estimate',waterLiters:'15',waterTariff:'20',waterSource:'Conta fictícia',waterDate:'2026-11-01',portionName:'Brownie 60 g',portionUnit:'g',portionAmount:'60',portionQty:'10'}).map(([name,value])=>({name,value,checked:false}));
    const d=saveDraft(db,ctx,'guided-recipe:new',{kind:'guided-recipe',version:0,data:{values,context:{},counts:{portion:1},step:3}});
    assert.deepEqual(d.data.values,values);
    assert.equal(getDraft(db,ctx,d.key).data.step,3);
    assert.equal(d.data.counts.portion,1);
    assert.throws(()=>getDraft(db,{tenantId:'b',userId:'test'},d.key),/não encontrado/);
    assert.throws(()=>getDraft(db,{tenantId:'a',userId:'other'},d.key),/não encontrado/);
  } finally {db.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('cenários de porção calculam vários tamanhos e saldo compartilhado sem alterar produtos', async () => {
  const {portionScenarios} = await import('../src/recipe-composition.js');
  const rows=[{name:'Brownie 60g',unit:'g',amount:60000,quantity:10},{name:'Brownie 80g',unit:'g',amount:80000,quantity:5}];
  const before=JSON.stringify(rows);
  const s=portionScenarios(rows,{unit:'g',amount:1200000},3600,'ESTIMADO');
  assert.deepEqual(s.items.map(x=>x.knownCost),[180,240]);
  assert.equal(s.balance.required,1000000);
  assert.equal(s.balance.remaining,200000);
  assert.equal(s.balance.shortage,0);
  assert.equal(JSON.stringify(rows),before);
  const invalid=portionScenarios([{...rows[0],unit:'ml'}],{unit:'g',amount:1200000},3600,'MEDIDO');
  assert.equal(invalid.items[0].knownCost,null);
  assert.equal(invalid.balance,null);
  assert.equal(portionScenarios(rows,{unit:'g',amount:1200000},3600,'INCOMPLETO').items[0].state,'INCOMPLETO');
});

test('receita guiada: prévia sem fatos, rendimento e porções persistidos, água entra uma vez no custo e mantém estimativa na produção', async () => {
  const {guidedRecipe}=await import('../src/guided.js');
  const {produce,costRecipe}=await import('../src/operations.js');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rec-integration-'));
  const db=database(dir);
  try {
    db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run('a','Teste');
    const ctx={tenantId:'a',userId:'test'}, r=repository(db,ctx);
    const p=r.create('product',{name:'Brownie',price:null,kind:'manufactured',desiredMarginBps:3000});
    r.create('finance-settings',{mode:'direct',hourlyTarget:0,feesBps:0,defaultMarginBps:3000});
    const input={journey:true,productId:p.id,productVersion:p.version,name:p.name,preparation:'cold',
      yield:20,physicalOutput:{unit:'g',amount:1200000},activeMinutes:0,noHeating:true,equipmentUses:[],
      extraKinds:'water',extra:null,extraComplete:true,includedLabor:0,costsReviewed:true,
      waterEstimate:{litersMilli:15000,tariff:2000,source:'Conta fictícia',date:'2026-11-01'},
      portions:[{name:'Brownie 60 g',unit:'g',amount:60000,quantity:10},{name:'Brownie 80 g',unit:'g',amount:80000,quantity:5}],
      lines:[{name:'Chocolate',unit:'g',amount:100000,reference:{amount:100000,total:3600,date:'2026-11-01'}}]};
    const rollback={};
    let preview;
    try { transaction(db,()=>{preview=guidedRecipe(db,ctx,input);throw rollback;}); }
    catch(e){if(e!==rollback)throw e;}
    assert.equal(r.list('recipe').length,0);
    assert.equal(r.list('ingredient').length,0);
    assert.equal(r.list('price-reference').length,0);
    assert.equal(r.list('product').length,1);
    assert.equal(preview.cost.total,3630);
    const saved=transaction(db,()=>guidedRecipe(db,ctx,input));
    assert.equal(saved.recipe.extra,30);
    assert.equal(saved.recipe.waterEstimate.state,'ESTIMADO');
    assert.equal(saved.cost.total,3630);
    assert.equal(saved.cost.state,'ESTIMADO');
    assert.equal(saved.recipe.output.amount,1200000);
    assert.equal(saved.recipe.yield,20);
    assert.equal(saved.recipe.portionScenarios.length,2);
    assert.deepEqual(saved.preparationSummary.portions.items.map(x=>x.knownCost),[182,242]);
    assert.equal(saved.preparationSummary.portions.balance.remaining,200000);
    assert.equal(r.list('product-composition').length,0);
    assert.equal(r.list('production').length,0);
    assert.equal(r.get('product',p.id).price,null);
    const ingredient=r.list('ingredient')[0];
    r.create('lot',{ingredientId:ingredient.id,amount:100000,initialAmount:100000,cost:3600,expires:'2099-12-31',status:'available'});
    assert.equal(costRecipe(r,saved.recipe).total,3630);
    const run=transaction(db,()=>produce(db,ctx,{recipeId:saved.recipe.id,batches:1,output:20,expires:'2099-12-31'}));
    assert.equal(run.costSnapshot.total,3630);
    assert.equal(run.costSnapshot.state,'ESTIMADO');
    assert.equal(run.costSnapshot.waterEstimate.cost,30);
    assert.equal(r.list('finished')[0].amount,20);
  } finally {db.close();fs.rmSync(dir,{recursive:true,force:true});}
});
