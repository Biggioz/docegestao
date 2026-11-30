const status = document.querySelector('#status'),
  summary = document.querySelector('#summary'),
  confirm = document.querySelector('#confirm');
const token = location.hash.slice(1);
const cash = (v) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v / 100);
let shown;
const element = (tag, text, cls = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
async function api(path, body) {
  const r = await fetch('/api/public/' + path, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, ...body }),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || 'Não foi possível abrir. Tente novamente.');
  return data;
}
function render(s) {
  shown = s;
  summary.replaceChildren(
    element('h2', s.company),
    element('p', `Olá, ${s.customer}. Confira itens, valores e prazo.`),
  );
  const list = element('ul', '');
  for (const item of s.items)
    list.append(element('li', `${item.quantity} × ${item.name} · ${cash(item.price)} cada`));
  summary.append(list);
  for (const [label, value] of [
    ['Total', s.total],
    ['Pagamento registrado', s.paid],
    ['Saldo', s.balance],
  ])
    summary.append(element('p', `${label}: ${cash(value)}`, 'value'));
  summary.append(
    element(
      'p',
      `${s.mode === 'delivery' ? 'Entrega' : 'Retirada'}: ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(s.dueAt))}`,
    ),
  );
  if (s.freight) summary.append(element('p', `Frete incluído: ${cash(s.freight)}`));
  if (s.discount) summary.append(element('p', `Desconto incluído: ${cash(s.discount)}`));
  if (s.notes) summary.append(element('p', s.notes));
  summary.append(element('p', `Versão ${s.version}. ${s.notice}`, 'muted'));
  summary.hidden = false;
  confirm.hidden = !!s.confirmedAt;
  status.textContent = s.confirmedAt
    ? 'Você já confirmou esta versão.'
    : 'Confira o resumo antes de confirmar. Isso não registra pagamento, produção ou entrega.';
}
confirm.addEventListener('click', async () => {
  confirm.disabled = true;
  try {
    const out = await api('confirm', { accept: true });
    render({ ...shown, confirmedAt: out.confirmedAt });
  } catch (e) {
    status.textContent = e.message;
    confirm.disabled = false;
  }
});
if (!/^[A-Za-z0-9_-]{43}$/.test(token))
  status.textContent = 'Link inválido. Peça um novo resumo ao negócio.';
else
  api('view', {})
    .then(render)
    .catch((e) => {
      status.textContent = e.message;
    });
