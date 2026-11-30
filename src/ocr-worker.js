import { createWorker } from 'tesseract.js';
process.once('message', async ({ imagePath, cachePath }) => {
  let worker;
  try {
    worker = await createWorker('por', 1, { cachePath, errorHandler: () => {} });
    const result = await worker.recognize(imagePath);
    process.send?.({ ok: true, text: result.data.text, confidence: result.data.confidence });
  } catch {
    process.send?.({ ok: false });
  } finally {
    if (worker) await worker.terminate();
    process.exit(0);
  }
});
