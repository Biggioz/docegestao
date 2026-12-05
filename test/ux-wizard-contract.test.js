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
