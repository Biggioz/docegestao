export function normalizeContactPhone(value = '') {
  const raw = String(value).replace(/^tel:/i, '').trim(),
    digits = raw.replace(/\D/g, '');
  if (!digits || !/^\+?[\d\s().-]+$/.test(raw)) return '';
  const phone = raw.startsWith('+')
    ? '+' + digits
    : digits.length === 10 || digits.length === 11
      ? '+55' + digits
      : '+' + digits;
  return /^\+[1-9]\d{9,14}$/.test(phone) ? phone : '';
}
export function prepareContacts(contacts, existing = []) {
  if (!Array.isArray(contacts) || contacts.length > 500)
    throw new Error('Selecione ou importe até 500 contatos por vez.');
  const seen = new Set(existing.map((c) => normalizeContactPhone(c.phone)).filter(Boolean));
  return contacts.map((c, index) => {
    const name = String(Array.isArray(c.name) ? c.name[0] || '' : c.name || '')
        .trim()
        .slice(0, 120),
      rawPhone = String(Array.isArray(c.tel) ? c.tel[0] || '' : c.phone || ''),
      phone = normalizeContactPhone(rawPhone);
    const reason = !name
      ? 'Nome ausente'
      : !phone
        ? 'Telefone inválido ou ausente'
        : seen.has(phone)
          ? 'Telefone já cadastrado ou repetido'
          : '';
    if (phone) seen.add(phone);
    return { index, name, phone: phone || rawPhone.slice(0, 40), reason, selected: false };
  });
}
export function parseVCard(raw) {
  if (typeof raw !== 'string' || raw.length > 1000000)
    throw new Error('O arquivo de contatos deve ter até 1 MB.');
  if (raw.includes('\uFFFD')) throw new Error('Reexporte o arquivo de contatos em UTF-8.');
  if (/(?:ENCODING=QUOTED-PRINTABLE|CHARSET=(?!UTF-8)[^:;]+)/i.test(raw))
    throw new Error('Exporte os contatos em vCard UTF-8, versão 3 ou 4.');
  const lines = raw
      .replace(/\r\n/g, '\n')
      .replace(/\n[ \t]/g, '')
      .split('\n'),
    contacts = [];
  const unescape = (s) =>
    s
      .replace(/\\[nN]/g, ' ')
      .replace(/\\([,;\\])/g, '$1')
      .trim();
  let current = null;
  for (const line of lines) {
    if (/^BEGIN:VCARD\s*$/i.test(line)) {
      current = { name: '', tel: [] };
      continue;
    }
    if (/^END:VCARD\s*$/i.test(line)) {
      if (current) contacts.push(current);
      current = null;
      if (contacts.length > 500) throw new Error('Importe até 500 contatos por arquivo.');
      continue;
    }
    if (!current) continue;
    const at = line.indexOf(':');
    if (at < 0) continue;
    const key = line
        .slice(0, at)
        .split(';')[0]
        .replace(/^item\d+\./i, '')
        .toUpperCase(),
      value = unescape(line.slice(at + 1));
    if (key === 'FN') current.name = value;
    else if (key === 'N' && !current.name)
      current.name = value.split(';').reverse().filter(Boolean).join(' ');
    else if (key === 'TEL') current.tel.push(value);
  }
  if (!contacts.length)
    throw new Error('Nenhum contato vCard encontrado. Escolha um arquivo .vcf válido.');
  return contacts;
}
