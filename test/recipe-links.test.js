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
