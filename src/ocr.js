import fs from 'node:fs/promises';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const fallback = {
  text: '',
  state: 'INCOMPLETO',
  notice:
    'OCR indisponível, demorado ou imagem ilegível. Use a entrada manual. O modelo de idioma exige download na primeira utilização; a foto é processada localmente.',
};
export async function recognizeLocal(imagePath, cachePath, { timeoutMs = 45000 } = {}) {
  await fs.mkdir(cachePath, { recursive: true, mode: 0o700 });
  // Processo separado permite encerrar inclusive workers que falham ao iniciar o modelo.
  return new Promise((resolve) => {
    let settled = false;
    const child = fork(fileURLToPath(new URL('./ocr-worker.js', import.meta.url)), [], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      windowsHide: true,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
      },
    });
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ...fallback }), timeoutMs);
    child.once('error', () => finish({ ...fallback }));
    child.once('exit', () => finish({ ...fallback }));
    child.once('message', (result) => {
      if (result?.ok && typeof result.text === 'string')
        finish({
          text: result.text.slice(0, 30000),
          confidence: result.confidence,
          state: 'PRECISA CONFERIR',
          notice:
            'OCR local; transcreva e revise os itens antes de registrar a compra. Nenhum estoque foi alterado.',
        });
      else finish({ ...fallback });
    });
    child.send({ imagePath, cachePath }, (error) => {
      if (error) finish({ ...fallback });
    });
  });
}
