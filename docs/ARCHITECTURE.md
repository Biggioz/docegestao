# Arquitetura selecionada para desenvolvimento

Decisão técnica desta implementação, em 06/11/2026: monólito local em Node.js 24, Express 5, SQLite e interface web sem framework, com CSS responsivo e recursos locais. Evita serviços pagos e reduz dependências operacionais. **Não representa aprovação de arquitetura de hospedagem pública.** Não usa o runtime de Sites/Cloudflare Workers; uma futura publicação exigirá adaptação ou hospedagem Node compatível, banco/arquivos duráveis e validação de custo.

## Camadas

Evolução 0.7.0: [FIN-UX-007](FINANCE-007.md). `src/finance-plan.js` valida fatos de custos, classificação, partes compartilhadas, revisões, ciclo recuperável e metas mensais. `src/finance.js` mantém resultado/auditoria e calcula preço por margem ou lucro mensal, sem mutações de simulação. `web/finance-planning.js` apresenta metas, custos e caixa numa tela; `web/finance.js` apresenta simulação e gráficos. Os novos tipos `financial-cost`, `financial-cost-revision`, `financial-goal` e `financial-goal-revision` usam o repositório empresarial existente, sem converter dados antigos. Novas despesas vinculadas guardam o snapshot da revisão confirmada. O contrato de compatibilidade inclui `runtime.planning=1`.

| Camada | Arquivos | Responsabilidade |
| --- | --- | --- |
| Interface | `web/` | Formulários condicionais, estados vazios, revisão, confirmação, mensagens e páginas futuras |
| HTTP/aplicação | `src/app.js` | Origem, sessão, CSRF, permissões, limites, rotas e transações idempotentes |
| Segurança | `src/security.js` | Argon2id, tokens, validação e autorização |
| Domínio comercial | `src/domain.js` | Clientes, catálogo, pedido, snapshot, agenda e mensagens |
| Operação | `src/operations.js` | XML, compra, recebimento, lotes, receita, produção, entrega e pagamento |
| Inteligência | `src/intelligence.js` | Cálculos e recomendações determinísticos com fontes e incompletudes |
| Integrações | `src/integrations.js` | Recuperação local/SMTP e Gemini restrito a texto público fixo |
| Análises | `src/analytics.js` | Intervalos, comparação e conciliação por dia sem mutação |
| Preferências e personagem | `src/preferences.js`, `src/avatar.js` | Preferências por pessoa/empresa, fotos pessoais e geração somente local |
| Persistência | `src/db.js` | Migrações v1/v2, repositório por empresa, auditoria e transação |

## Modelo

A migração v2 acrescenta `preferences(tenant_id,user_id,version,data)` e `personal_assets(tenant_id,asset_id,user_id)`. Imagens pessoais exigem o mesmo usuário e empresa e não podem ser usadas pelo catálogo ou pelos resumos públicos. A consulta automática de avisos é autenticada e não renova `last_seen`.

Identidade: `users`, `tenants`, `memberships`, `sessions`, `resets`. Negócio: `records(tenant_id,id,type,version,data,created_at,updated_at)` com chave composta, índice por empresa/tipo e documento JSON validado pelos serviços. Tipos: customer, product, order, ingredient, purchase, lot, recipe, production, finished, payment, expense, loss, reminder. Arquivos: `assets`, privados por empresa. Resumos: `links` com hash, empresa/pedido/versão, expiração e snapshot. Infraestrutura: `audit`, `idempotency`, `limits`, `migrations`.

A modelagem JSON permite evolução nesta fase; relações entre tipos são validadas no serviço e **não têm todas as constraints de um esquema relacional normalizado**. A revisão antes de produção deve normalizar entidades críticas, adicionar migrações de evolução e avaliar PostgreSQL com RLS. SQLite não oferece RLS: o isolamento atual depende do repositório e das verificações no servidor. O cliente nunca fornece `tenant_id` para autorizar um registro.

```mermaid
flowchart LR
  Account[Conta e empresa] --> Customer[Cliente]
  Customer --> Order[Pedido versionado]
  Product[Produto e foto] --> Order
  Order --> Summary[Snapshot privado com token]
  Summary --> Approval[Confirmação do resumo]
  Order --> Accepted[Aceite de atendimento]
  Accepted --> Plan[Planejamento somente leitura]
  Purchase[Compra revisada] --> Receipt[Recebimento físico]
  Receipt --> Lots[Lotes de ingredientes]
  Recipe[Receita versionada] --> Plan
  Lots --> Run[Produção realizada]
  Recipe --> Run
  Run --> Finished[Lotes acabados]
  Finished --> Delivery[Entrega registrada]
  Order --> Payment[Pagamento declarado]
```

## Eventos e consistência

Mutações do negócio ocorrem em `BEGIN IMMEDIATE`, com auditoria e cache de resultado na mesma transação. Uma chave `Idempotency-Key` por intenção impede repetir pedidos/recebimentos/produções/entregas/pagamentos. Reutilizar a chave com outro conteúdo retorna conflito. Atualizações exigem versão vigente; cliente recebe 409 se o registro mudou.

Geração de link e preparação de mensagens não persistem o token em texto no cache de resultado. Em repetição da mesma chave, exigem gerar outra prévia; um novo link revoga o anterior. O e-mail local de recuperação contém o token para permitir o teste offline e fica fora do diretório público. Reset consome token e revoga todas as sessões da conta.

Confirmar resumo escreve metadado de aprovação, mantendo a versão comercial. A operação é idempotente e audita somente a primeira confirmação. Não aceita atendimento automaticamente, não cria pagamento e não movimenta estoque. Editar pedido/cliente/configuração comercial invalida links; pagamento e mudança de status também invalidam versões anteriores, de maneira conservadora.

Compra documentada ≠ recebimento físico ≠ pagamento ao fornecedor ≠ consumo em produção. Entrega não consome ingredientes de novo. Cancelamento de pedido pago e devolução/estorno ainda são bloqueados/indisponíveis, em vez de reescrever histórico.

## Unidades, arredondamento e custos

- Moeda em **centavos inteiros**. Ingredientes em milésimos da unidade-base (1000 = 1 g, 1 ml ou 1 un); produto acabado/pedido em unidades inteiras.
- Proporções usam BigInt, com arredondamento de metade para longe de zero. Recebimentos parciais e consumo/entrega alocam custo pela diferença acumulada para preservar centavos no total.
- Consumo por vencimento (FEFO), desempate por criação. Não é apresentado como política contábil fiscal de custeio. Validade é data local de São Paulo, apta até o fim do dia informado; condição real do alimento é responsabilidade de conferência.
- Custo de referência da receita: última observação documental do ingrediente equivalente × quantidade utilizada / quantidade comprada + energia + outros custos conhecidos. Não significa custo de todo o estoque nem preço vigente do mercado.
- Produção grava os lotes consumidos e snapshot imutável de custos efetivos dos ingredientes + energia/outros informados. Mudanças posteriores não reescrevem produções passadas.
- Desconto é rateado entre linhas por diferença acumulada; frete fica fora do ranking de receita de produto. Recebimento de caixa é separado de entrega.
- Energia: consumo/h × duração/60 × preço da unidade × parcela do ciclo. Botijão usa preço/kg e massa real declarada. Sem consumo/fonte, INCOMPLETO; consumo informado como estimado mantém ESTIMADO.
- Planejamento usa pedidos aceitos, acabado apto por data, rendimento e ingredientes; aloca virtualmente lotes para não contar o mesmo saldo duas vezes. Não é uma reserva transacional nem considera calendário de máquinas/mão de obra nesta versão.

## Campos e experiência

Cliente existente reaproveita contato; e-mail opcional; endereço aparece apenas em entrega. Seleção de produto recupera preço/foto do catálogo. XML fornece sugestão sujeita à revisão; valores derivados não são editáveis como fatos. Receita pergunta energia conforme a escolha e aceita desconhecido com incompletude explícita. A implementação cobre parte do UX-FORM-001; ainda não há o motor completo de proveniência por campo/confiança/dependências.

As seis rotas FUT são renderizadas a partir de títulos e benefícios fixos, sem formulário, ação ou endpoint específico de execução. A existência de histórico não as desbloqueia.


## Incremento 0.5.0

06/11/2026: consultar [registro verificável da entrega 0.5.0](IMPLEMENTATION-005.md). Jornada adaptativa, rascunhos persistentes pessoais (migration 003), referências manuais de preço e receita com custo parcial. 80 testes aprovados; produção continua bloqueada. As menções históricas anteriores sobre rascunhos somente em memória e preço obrigatório foram superadas neste incremento. As demais pendências permanecem.


## Auditoria financeira — 0.6.0 | 06/11/2026

Consulte [FIN-AUD-006](FINANCIAL-AUDIT-006.md) e [papel do auditor](roles/FINANCIAL-AUDITOR.md). Simulador de preço/custo/trabalho, proteção de ofertas por custo total, precisão do radar, datas locais, perda com custo, vínculo opcional de pagamento de compra e auditoria somente leitura. 114 testes aprovados, zero falhas; verificação de dependências sem vulnerabilidade conhecida reportada. Banco existente preservado: nenhuma divergência nos invariantes executados e 27 entregas com custo incompleto. Produção pública e fechamento contábil continuam pendentes.
