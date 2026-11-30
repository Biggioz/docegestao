import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadLocalGeminiKey } from '../src/local-secrets.js';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-secret-test-')),
  dir = path.join(root, 'DoceGestao'),
  file = path.join(dir, 'gemini-api-key.dpapi');
fs.mkdirSync(dir);
fs.writeFileSync(file, 'encrypted-test-fixture');
after(() => {
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
  fs.rmdirSync(root);
});
test('chave explícita é preservada e recurso desligado não tenta descriptografar', async () => {
  let calls = 0;
  const decrypt = async () => {
      calls++;
      throw Error('not expected');
    },
    env = { GEMINI_API_KEY: 'fake-existing-test-key', GEMINI_ENABLED: 'true' };
  assert.equal(
    await loadLocalGeminiKey({ env, platform: 'win32', localAppData: root, decrypt }),
    'environment',
  );
  assert.equal(env.GEMINI_API_KEY, 'fake-existing-test-key');
  assert.equal(
    await loadLocalGeminiKey({
      env: { GEMINI_ENABLED: 'false' },
      platform: 'win32',
      localAppData: root,
      decrypt,
    }),
    'disabled',
  );
  assert.equal(calls, 0);
});
test('segredo local válido vai somente para o ambiente de servidor fornecido', async () => {
  const env = { GEMINI_ENABLED: 'true' };
  assert.equal(
    await loadLocalGeminiKey({
      env,
      platform: 'win32',
      localAppData: root,
      decrypt: async () => '  fake-local-key-for-test-2026\r\n',
    }),
    'windows-protected',
  );
  assert.equal(env.GEMINI_API_KEY, 'fake-local-key-for-test-2026');
  assert.notEqual(process.env.GEMINI_API_KEY, env.GEMINI_API_KEY);
});
test('falha de DPAPI ou conteúdo inválido mantém segredo ausente sem propagar erro sensível', async () => {
  for (const decrypt of [
    async () => {
      throw Error('fake-sensitive-data');
    },
    async () => 'invalid\nheader:data',
    async () => '',
    async () => 'x'.repeat(513),
  ]) {
    const env = { GEMINI_ENABLED: 'true' };
    assert.equal(
      await loadLocalGeminiKey({ env, platform: 'win32', localAppData: root, decrypt }),
      'unavailable',
    );
    assert.equal(env.GEMINI_API_KEY, undefined);
  }
});
test('arquivo ausente, plataforma diferente ou tamanho excessivo não chama descriptografia', async () => {
  let calls = 0;
  const decrypt = async () => {
      calls++;
      return 'fake-local-key-for-test-2026';
    },
    env = { GEMINI_ENABLED: 'true' };
  assert.equal(
    await loadLocalGeminiKey({ env, platform: 'linux', localAppData: root, decrypt }),
    'unavailable',
  );
  assert.equal(
    await loadLocalGeminiKey({
      env,
      platform: 'win32',
      localAppData: path.join(root, 'missing'),
      decrypt,
    }),
    'unavailable',
  );
  fs.writeFileSync(file, 'x'.repeat(16385));
  try {
    assert.equal(
      await loadLocalGeminiKey({ env, platform: 'win32', localAppData: root, decrypt }),
      'unavailable',
    );
  } finally {
    fs.writeFileSync(file, 'encrypted-test-fixture');
  }
  assert.equal(calls, 0);
});
