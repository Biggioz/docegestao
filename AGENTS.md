# DoceGestão — controles de implementação

Para alterações em qualquer fluxo com efeito financeiro, aplique o papel definido em
[Auditor financeiro transversal](docs/roles/FINANCIAL-AUDITOR.md) e consulte
[Auditoria financeira 0.6.0](docs/FINANCIAL-AUDIT-006.md). Isso inclui cadastros,
receitas, compras, estoque, produção, pedidos, pagamentos, relatórios e ofertas.

Use centavos inteiros, BigInt para proporções e comparação das frações originais.
Arredonde apenas nos limites definidos; custos acumulados devem conservar centavos.
Uma unidade exibida arredondada não pode autorizar oferta abaixo do custo da receita.
Use o dia de America/Sao_Paulo em todos os relatórios de fatos com instante UTC.

Simular, explicar, consultar fonte e navegar não cria fatos nem altera catálogo.
Custos ausentes não são zero. Não adote meta universal de margem. Diferencie caixa,
receita de entregas, contribuição, resultado parcial e remuneração do proprietário.
Não reescreva snapshots ou complete retroativamente dados desconhecidos.

Antes de entregar mudanças financeiras, execute os testes afetados, `npm test` e
`npm run check`. A auditoria `npm run audit:finance` é somente leitura e gera
evidência local sem nomes/contatos/valores comerciais. Não publique banco,
segredos, logs privados ou identificadores de clientes. Documente o que foi
verificado, os limites e os fatos ainda pendentes. Nenhum movimento monetário real,
mudança comercial irreversível, contratação ou lançamento público sem autorização.

## Usabilidade e qualidade contínua

Para mudanças de interface e jornadas, aplicar [UX-TEST-001](docs/UX-TEST-001.md),
complementar a DIR-UX-QUALITY-001, DIR-AG-GOV-001 e GOV-SYNC-001. Consultar
os documentos oficiais atuais, reaproveitar componentes, revisar o fluxo por
necessidade real, testar regressão, mobile, teclado e recuperação de erros.
Personas sintéticas geram hipóteses; resultados de usuários reais exigem observação.
Preservar as regras financeiras acima. Registrar evidência e limitações;
não declarar testes ou publicação sem verificação. Não introduzir React/Tailwind
apenas para adotar padrões de uma biblioteca visual.

## DIR-UX-INTERACT-001 — interação autoexplicativa

Diretriz aprovada em 05/12/2026, registrada no Blueprint e detalhada em UX-DS-001,
UX-FORM-001, CST-PRD-001 e IMPL-PLAN-001. Aplicar a toda jornada: decisão primeiro,
composição/origem ao consultar, configuração/correção depois. Indicadores relevantes
com destino explícito; distinguir campos editáveis, valores calculados e comandos.
Escolher controles por precisão, frequência, opções, risco e contexto; não por estética
isolada. Secundários recolhidos, riscos e consequências visíveis. Nenhuma consulta ou
simulação altera fatos. Não esconder ações críticas em ícones ambíguos. Reutilizar
componentes e preservar acessibilidade, filtros, rascunhos e permissões. Justificar a
escolha e executar os cenários de interação em UX-TEST-001; não criar outro motor
financeiro nem introduzir dependências para copiar um design system.
