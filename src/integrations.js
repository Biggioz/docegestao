import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { rateLimit, fail } from './security.js';

export async function sendReset(config, to, token) {
  const link = `${config.origin}/reset#${token}`;
  const body = `Você solicitou redefinir sua senha no DoceGestão. Abra este link em até 20 minutos:\n${link}\nSe não pediu, ignore. O link é de uso único.`;
  if (config.mailMode === 'local' && config.env !== 'production') {
    const dir = path.join(config.dataDir, 'mail');
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(dir, `${randomUUID()}.txt`), `Destinatário: ${to}\n\n${body}`, {
      mode: 0o600,
    });
    return;
  }
  if (config.mailMode !== 'smtp') throw new Error('Transporte de e-mail não configurado.');
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    connectionTimeout: 10000,
    socketTimeout: 15000,
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject: 'Redefinir senha — DoceGestão',
    text: body,
  });
}

// O chamador só fornece um identificador de texto público pré-definido.
// Nenhum prompt livre, registro de empresa ou dado pessoal entra neste caminho.
const publicPrompts = {
  onboarding:
    'Escreva em português brasileiro uma dica genérica de até 140 caracteres sobre conferir quantidades ao cadastrar uma receita. Não inclua números, nomes ou promessa de resultado.',
};
export async function publicTip(db, key, fetcher = fetch) {
  const fallback = {
    text: 'Confira as quantidades e o rendimento da receita antes de calcular o custo.',
    source: 'regra local',
  };
  if (key !== 'onboarding') fail('Conteúdo não permitido.');
  if (
    process.env.GEMINI_ENABLED !== 'true' ||
    !process.env.GEMINI_API_KEY ||
    !process.env.GEMINI_MODEL
  )
    return fallback;
  const model = process.env.GEMINI_MODEL;
  if (!/^[a-zA-Z0-9.-]+$/.test(model)) return fallback;
  try {
    rateLimit(
      db,
      'gemini:global:' + new Date().toISOString().slice(0, 10),
      Math.min(5, Math.max(1, Number(process.env.GEMINI_DAILY_LIMIT) || 5)),
      86400000,
    );
    const response = await fetcher(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: publicPrompts[key] }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 100 },
        }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) return fallback;
    const data = await response.json(),
      tip = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof tip !== 'string' || tip.length > 200 || /[\d@<>]|https?:/i.test(tip))
      return fallback;
    return { text: tip.trim(), source: 'Gemini — texto genérico, revise' };
  } catch {
    return fallback;
  }
}
