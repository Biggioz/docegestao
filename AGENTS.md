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
