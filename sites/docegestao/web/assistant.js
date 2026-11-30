import { icon } from './icons.js';
import { returnHref } from './routes.js';
export function alertKey(a) {
  const source = [a.kind, a.entityId, a.fact, a.impact, a.why].join('|');
  let n = 2166136261;
  for (let i = 0; i < source.length; i++) {
    n ^= source.charCodeAt(i);
    n = Math.imul(n, 16777619);
  }
  return `${a.kind}:${a.entityId}:${(n >>> 0).toString(36)}`;
}
export function unreadAlerts(alerts, seen = []) {
  const known = new Set(seen);
  return alerts.filter((a) => !known.has(alertKey(a)));
}
export function adviceFor(alert, preferences = {}) {
  const intro =
    {
      warm: 'Vamos cuidar disso com calma, um passo de cada vez.',
      direct: 'Este é o próximo ponto para conferir.',
      encouraging: 'Eu consigo me organizar melhor começando por este passo.',
    }[preferences.tone] || 'Vamos conferir este ponto.';
  return {
    intro,
    fact: alert.fact,
    impact: alert.impact,
    why: alert.why,
    urgent: alert.priority === 0,
  };
}
export function personaImage(c, cls = 'persona-image') {
  const p = c.state.me.preferences || {};
  return p.avatarId
    ? `<img class="${cls}" src="/api/assets/${c.h(p.avatarId)}" alt="Personagem ${c.h(p.assistantName || 'Minha parceira')}">`
    : `<span class="${cls} persona-fallback" aria-hidden="true">${icon('cupcake')}</span>`;
}
export function renderAssistant(c, { seen = [], invitation = false, panel = false } = {}) {
  const p = c.state.me.preferences || {},
    alerts = c.state.insights.alerts,
    unread = unreadAlerts(alerts, seen),
    name = c.h(p.assistantName || 'Minha parceira');
  if (p.assistantEnabled === false) return '';
  const lead = unread[0] || alerts[0],
    a = lead && adviceFor(lead, p);
  return `<aside class="assistant-widget" aria-label="Sua personagem assistente">${invitation && a && !panel ? `<section class="assistant-invitation" role="status"><button class="assistant-dismiss" data-action="assistant-dismiss" aria-label="Dispensar aviso da personagem">${icon('close')}</button><span class="eyebrow">${a.urgent ? 'Precisa de atenção' : 'Um novo ponto para você'}</span><strong>${name}</strong><p>${c.h(a.fact)}</p><button data-action="assistant-open" class="primary small">Abrir orientação ${icon('arrow')}</button></section>` : ''}${
    panel
      ? `<section class="assistant-panel" aria-label="Orientações da sua personagem"><header><div>${personaImage(c)}<span><strong>${name}</strong><small>Sua versão conselheira · assistente virtual</small></span></div><button data-action="assistant-close" class="ghost" aria-label="Fechar orientações">${icon('close')}</button></header><p class="assistant-intro">${a ? c.h(a.intro) : 'Tudo em dia nos registros atuais. Vamos seguir acompanhando.'}</p><div class="assistant-feed">${
          alerts.length
            ? alerts
                .slice(0, 12)
                .map(
                  (alert) =>
                    `<article class="assistant-alert ${alert.priority === 0 ? 'urgent' : ''}"><span class="eyebrow">${alert.priority === 0 ? 'Atenção urgente' : 'Conferir na operação'}</span><h3>${c.h(alert.fact)}</h3><p>${c.h(alert.impact)}</p><details><summary>Por que estou vendo isso?</summary><p>${c.h(alert.why)}</p></details><a class="button secondary small" href="${c.h(returnHref('#' + alert.route))}">${c.h(alert.action)} ${icon('arrow')}</a></article>`,
                )
                .join('')
            : '<p class="muted">Novas orientações aparecem conforme os registros. Confira sempre a situação real antes de agir.</p>'
        }</div><footer><button class="ghost small" data-action="assistant-refresh">Atualizar orientações</button><a href="#settings?section=assistant">Personalizar minha personagem</a><small>Orientações calculadas a partir dos seus registros. Nenhuma ação é executada pela personagem.</small></footer></section>`
      : ''
  }<button class="assistant-launcher" data-action="${panel ? 'assistant-close' : 'assistant-open'}" aria-expanded="${panel}" aria-label="${panel ? 'Fechar' : 'Abrir'} orientações de ${name}${unread.length ? ' · ' + unread.length + ' novas' : ''}">${personaImage(c)}${unread.length ? `<span class="assistant-count">${Math.min(unread.length, 99)}</span>` : ''}<span class="assistant-launcher-label">${name}</span></button></aside>`;
}
export function renderAssistantSettings(c) {
  const { h, state } = c,
    p = state.me.preferences || {},
    available = state.me.capabilities?.avatarGeneration;
  return `<section class="card assistant-settings" id="assistant"><div class="section-head"><div><span class="eyebrow">Do seu jeito</span><h2 tabindex="-1">Minha versão conselheira</h2></div>${personaImage(c, 'persona-settings-image')}</div><p class="muted">Uma personagem inspirada em você para acompanhar os fatos do negócio. Você escolhe o nome, a imagem e como prefere receber orientações.</p><form data-form="assistant"><div class="form-error" role="alert"></div><div class="fields"><label>Nome da personagem<input name="assistantName" value="${h(p.assistantName || 'Minha parceira')}" maxlength="60" required></label><label>Jeito de conversar<select name="tone"><option value="warm" ${p.tone === 'warm' ? 'selected' : ''}>Acolhedor · vamos cuidar disso juntas</option><option value="direct" ${p.tone === 'direct' ? 'selected' : ''}>Direto · vamos ao próximo passo</option><option value="encouraging" ${p.tone === 'encouraging' ? 'selected' : ''}>Minha voz conselheira · eu consigo me organizar</option></select></label><label class="check"><input name="assistantEnabled" type="checkbox" ${p.assistantEnabled !== false ? 'checked' : ''}>Mostrar minha personagem no sistema</label><label class="check"><input name="popups" type="checkbox" ${p.popups !== false ? 'checked' : ''}>Avisar quando houver um ponto novo ou urgente</label><div class="portrait-upload"><h3>Sua imagem</h3><p>Use uma ilustração pronta ou uma foto sua para gerar a personagem quando a IA local estiver disponível.</p><label>Foto ou ilustração · JPG, PNG ou WebP até 5 MB<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"><span data-photo-preview></span></label><button type="button" data-action="camera-file" data-id="photo" data-facing="user" class="secondary small">${icon('camera')} Tirar uma foto</button><label>Esta imagem é<select name="avatarKind"><option value="illustration" ${p.avatarKind !== 'photo' ? 'selected' : ''}>Uma ilustração pronta</option><option value="photo" ${p.avatarKind === 'photo' ? 'selected' : ''}>Minha foto</option></select></label><label class="check"><input type="checkbox" name="authorized">Tenho autorização para usar a imagem escolhida e, se solicitar, processá-la na IA local</label>${p.avatarId ? '<label class="check"><input type="checkbox" name="removeAvatar">Usar o símbolo padrão no lugar da imagem atual</label>' : ''}<input type="hidden" name="avatarId" value="${h(p.avatarId || '')}"></div><div class="notice">${available ? 'A geração acontece no serviço de IA configurado neste computador. Confira o resultado antes de usá-lo.' : 'A geração pela foto aguarda uma IA local configurada. Você já pode usar sua foto ou ilustração pronta. Não enviamos imagens pessoais ao Gemini gratuito.'}</div></div><div class="form-actions"><button type="submit" class="primary" value="save">Salvar personagem</button><button type="submit" class="secondary" value="generate" ${available ? '' : 'disabled'}>Criar ilustração pela foto</button><button type="button" class="ghost" data-action="assistant-preview">Ver exemplo de orientação</button></div><p class="small-note muted">Imagem e preferências são pessoais nesta empresa. Sem envio a APIs externas. Os cálculos e avisos funcionam sem IA generativa.</p></form></section>`;
}
