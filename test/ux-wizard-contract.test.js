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
