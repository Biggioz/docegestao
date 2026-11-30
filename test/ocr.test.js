import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { recognizeLocal } from '../src/ocr.js';
test('supervisor de OCR encerra processo excedente e mantém entrada manual', async () => {
  const fallback = await recognizeLocal(
    'unused',
    path.join(os.tmpdir(), 'docegestao-ocr-test-cache'),
    { timeoutMs: 5 },
  );
  assert.equal(fallback.state, 'INCOMPLETO');
  assert.match(fallback.notice, /entrada manual/);
  assert.equal(fallback.text, '');
});
