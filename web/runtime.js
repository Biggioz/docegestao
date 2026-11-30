const updateMessage =
  'O servidor local ainda está em uma versão anterior. Reinicie o DoceGestão pelo arquivo Iniciar-DoceGestao.cmd e atualize esta página. Seus dados continuam salvos.';

export function validateRuntimePayload(me, data, insights) {
  if (me?.runtime?.api !== 1 || me.runtime.finance !== 1) throw new Error(updateMessage);
  const common = ['product', 'order', 'customer', 'recipe', 'purchase', 'ingredient'];
  if (!common.every((type) => Array.isArray(data?.[type])) || !Array.isArray(insights?.alerts))
    throw new Error(
      'Não foi possível carregar os registros da empresa. Atualize a página e tente novamente.',
    );
  if (
    ['owner', 'manager'].includes(me.role) &&
    (me.runtime.planning !== 1 ||
      me.runtime.financeVisual !== 1 ||
      !insights.finance?.dashboard?.period ||
      !Array.isArray(insights.finance?.missing) ||
      !Array.isArray(insights.finance?.payables))
  )
    throw new Error(updateMessage);
}
