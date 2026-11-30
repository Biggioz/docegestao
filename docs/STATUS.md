# Funcionalidades efetivamente implementadas

**0.15.0 · 23/11/2026:** [importação privada e média ponderada](IMPORTS-015.md). 191 testes, Worker 18 cenários, sintaxe 81 arquivos; auditoria zero erros/27 avisos históricos. Prévia, escopo, referências e rascunhos; nenhuma criação automática de fatos operacionais. Piloto real permanece sem homologação.

**Atualização 0.14.0 · 21/11/2026:** [estabilização e limites atuais](STABILIZATION-014.md). 185 testes, 78 arquivos com sintaxe válida, Worker 17 cenários; auditoria 0 erros/27 avisos históricos. Custo de preparo consistente, referência de preço progressiva, conta vazia/demonstração e resumo restrito ao token. As seções anteriores são históricas. Site público com painel autenticado; piloto com dados reais continua bloqueado.

**0.11.0:** [jornada de preparo](KITCHEN-011.md), 169 testes, 73 arquivos, auditoria 0 erros/27 avisos históricos. Equipamentos reutilizáveis e resumo no servidor; biblioteca e extras ainda parciais. Mesmo Site privado.

**0.10.1 · 07/11/2026:** [campos numéricos formatados](FORMATS-0101.md): reais, minutos, peso/volume e percentuais durante a digitação, normalização exata e rascunhos preservados. 168 testes; 71 arquivos com sintaxe validada; auditoria somente leitura 0 erros/27 avisos históricos.

**07/11/2026 · 0.10.0:** [simplicidade e finanças](SIMPLICITY-010.md): referência empresarial, tempo ativo versionado, margem opcional, simulador por objetivo e preço com revisão explícita. 160 testes e sintaxe de 69 arquivos; zero erros nos invariantes auditados, 27 avisos históricos preservados. Mesmo Site privado, sem reinicializar dados. Piloto real continua bloqueado.

**Estado histórico: 0.8.0.** Consulte [reformulação de Finanças e validação](FINANCE-008.md). 141 testes aprovados; uso local, sem homologação de produção.

**Estado histórico — 0.7.0, 07/11/2026:** [FIN-UX-007](FINANCE-007.md). Finanças única com metas mensais no topo, faturamento de entregas separado de caixa/lucro, custos previstos classificados por fatos, revisão, arquivamento/lixeira recuperável e pagamento confirmado separado. Simulador com gráficos clicáveis, preço por margem ou meta de lucro atribuída ao produto, hora fracionária conservada no agregado e capacidade por receitas inteiras. **133/133 testes aprovados; 60 arquivos com sintaxe validada.** Auditoria somente leitura: zero divergências nos invariantes executados e as mesmas 27 entregas com custo incompleto. Resultado completo, rateio global entre produtos, folha, depreciação e gates de produção permanecem pendentes. Os registros abaixo preservam a evolução histórica.

Entrega 0.4.1, 06/11/2026. “Implementado localmente” significa código, persistência e fluxo disponíveis; não significa produção, homologação total ou cumprimento de todos os critérios históricos dos PRDs.

A revisão de [UX/UI 0.2](UX-REVIEW-002.md) acrescentou navegação por tarefas, cinco destinos móveis, busca de cadastros, abas de produção, filtros por data, compras/recebimentos e formulários guiados, revisão de impacto e rascunhos em memória da aba. Os limites funcionais abaixo continuam aplicáveis; o refinamento visual não conclui automaticamente os gates de lançamento.

A revisão de [navegação 0.3](UX-NAVIGATION-003.md) torna os indicadores consultáveis: entregas por período, composição do resultado, custo do produto e encomendas já filtradas. Inclui detalhe de pedido somente leitura, alocação do acabado, seções financeiras, busca de produto contextual e links com filtros/retorno. Consultar não registra operações.

A revisão [0.4 — painel e personagem](EXPERIENCE-004.md) acrescenta análises por período, demonstração de 90 dias, valores ocultos por pessoa/empresa, captura de fotos, importação revisada de contatos e personagem privada com orientações/avisos. Geração de ilustração preparada para serviço local opcional; sem modelo instalado ou geração real homologada.

A revisão 0.4.1 acrescenta leitura de chave protegida por DPAPI do Windows, fora do projeto/OneDrive. A chave de teste autorizada foi mantida localmente. Autenticação Google validada; geração genérica encontrou erro/timeout e preservou fallback. Veja `API-TEST-0041.md`.

## Fundação e primeiro fluxo

| Área | Implementado | Limite atual |
| --- | --- | --- |
| Conta/empresa | Registro atômico, login Argon2id, sessão, logout e recuperação de uso único | Sem verificação de e-mail ou MFA; recuperação local por arquivo; SMTP não homologado |
| Multiempresa/permissões | Empresa ativa, memberships, papéis, isolamento de dados/arquivos, concessão e revogação no servidor | Gestão de equipe simples; revogação disponível pela API; UI de revogação será ampliada |
| Perfil/empresa | Nome do usuário/empresa, logo seguro, WhatsApp comercial, teste, exibição opcional no resumo | Alterar não conecta a conta WhatsApp; só proprietários/gerentes alteram empresa |
| Cliente | Busca local, cadastro mínimo, telefone normalizado, e-mail opcional, bloqueio de duplicidade, autorização/oposição promocional | Sem fusão de duplicados ou importação de contatos |
| Produto | Nome, preço, foto privada, validade usual, margem mínima, edição | Unidade de venda inteira; fluxo de revenda pronto está incompleto |
| Pedido | Vários produtos, snapshots de preço/foto, desconto, frete, prazo, entrega/retirada, endereço condicional, versões | Sem estorno, devolução ou edição após encerramento |
| Resumo | Página visual privada, versão, fotos reais disponíveis, saldo/prazo, aprovação idempotente e revogação | Localhost não é acessível ao cliente externo; identidade do portador não verificada |
| WhatsApp | Cinco modelos com destinatário visível e preparação manual; oferta exige foto/custo/saldo apto/permissão | Não envia/anexa automaticamente; não prova envio; anexação manual e impressão/PDF pelo navegador |
| Agenda | Pedidos no calendário interno, exportação .ics em UTC com indicação São Paulo, lembretes internos | Sem sincronização externa ou notificações |
| Caixa | Pagamentos parciais e despesas pagas, recebível e caixa registrado | Não é conciliação, lucro líquido, contabilidade ou emissão fiscal |
| Auditoria/backup | Trilha, idempotência e restauração de banco/imagens com revogação de tokens | Backups privados locais sem criptografia própria; cópia externa ainda pendente |

## Dez inteligências: primeira implementação

| ID | Disponível agora | O que ainda falta para homologar o módulo completo |
| --- | --- | --- |
| INT-01 Leitor de notas | XML de NF-e parseado localmente; edição/classificação; OCR local devolve texto para revisão; entrada manual | OCR não converte automaticamente todas as linhas em formulário; teste de leitura de notas reais, confiança por campo, leitura QR e suporte fiscal ampliado |
| INT-02 Lista de compras | Déficit por ingrediente para pedidos aceitos, rendimento, acabado e lotes aptos na data; memória de cálculo | Salvar/editar listas como entidade e fluxo completo de revisão/compra; reservas transacionais |
| INT-03 Radar histórico | Última/anterior/menor compra, fornecedor/data/fonte e preço normalizado por unidade-base; aumento factual | Catálogo robusto de equivalências/embalagens, descontos/frete detalhados; hoje usuário revisa a equivalência e valor líquido |
| INT-04 Estoque/validade | Vencidos excluídos, próximos de vencer, saldo mínimo manual, faltas de pedidos e perda justificada | Política por categoria/lote impróprio, alertas persistentes deduplicados e notificações reais |
| INT-05 Planejador | Plano somente leitura por prazo, fornadas, capacidade por ingredientes, faltantes e acabado apto | Restrição de equipamentos/mão de obra, plano persistido e reservas. Não aprovar capacidade física completa pela tela atual |
| INT-06 Custo por receita | Receita versionada, materiais, energia/GLP/GN/eletricidade e outros custos, rendimento, fontes e estados | Motor completo de custos fixos/mistos/tributos, calibração energética, perdas e comparação contra rendimento real com UX avançada |
| INT-07 Protetor de margem | Contribuição de referência e efeito por fornada/unidade da mudança de preço documental | Comparação antes/depois mais detalhada e associação ao impacto econômico de cada pedido; limiares de prioridade mais ricos |
| INT-08 Rentabilidade | Ranking de entregas por período com quantidade/receita/custo histórico/contribuição e estado; cliente comprador/recorrente por entregas | Devoluções/estornos, análise de ruptura observada e filtros independentes de vendido/entregue/pago/devolvido |
| INT-09 Simulador | Desconto/novo preço efetivo, contribuição e fator hipotético de unidades, sem mutação | Taxas/tributos/canais estruturados; atualmente entram como custo adicional conferido |
| INT-10 Próxima ação | Priorização por regras, um foco principal, fonte/explicação, navegação para revisar/corrigir, adiar em lembrete interno | Recomendações versionadas persistidas, histórico SUPERADO, impacto econômico/urgência completos e cartão de revisão específico para toda mutação |

Nenhum dos dez está rotulado como “homologado para lançamento”. O núcleo disponível permite validar uma cadeia real de operações locais, mas os gates de lançamento dos PRDs permanecem abertos.

## Seis módulos futuros

Melhor dia para comprar; Comparador de cestas e fornecedores; Pesquisa de preços atuais; Previsão de demanda e vendas; Pergunte ao DoceGestão; Sugestão inteligente de campanhas.

Todos mostram somente título, benefício futuro e EM BREVE. Sem configuração, formulário ou operação de backend. A oferta individual manual do CRM não ativa campanhas inteligentes.

## Próximas entregas

1. Ampliar matriz de autorização e normalizar dados; MFA, verificação de e-mail, SMTP homologado, política de retenção e infraestrutura HTTPS gratuita validada.
2. Homologar F1 com usuários e celulares; melhorar rascunhos, erro de rede, compartilhamento nativo/arte e revogação de equipe pela interface.
3. Completar OCR com revisão por linha, equivalência, unidades fiscais e recebimento/contas sem duplicar custos.
4. Completar reserva/capacidade/receitas/custos e ajustes/estornos com eventos imutáveis, depois aceites completos INT-01..10.
5. Validar carga, segurança independente, restauração externa, privacidade e custo antes de piloto real/comercialização.


## Atualização 0.5.0

06/11/2026: consultar [registro verificável da entrega 0.5.0](IMPLEMENTATION-005.md). Jornada adaptativa, rascunhos persistentes pessoais (migration 003), referências manuais de preço e receita com custo parcial. 80 testes aprovados; produção continua bloqueada. As menções históricas anteriores sobre rascunhos somente em memória e preço obrigatório foram superadas neste incremento. As demais pendências permanecem.


## 0.5.1 — primeiros passos discretos

Faixa compacta no Início, guia aberto por escolha, bolinhas amarelas derivadas de dados pendentes e uma orientação contextual por aba. Rascunhos saíram dos cartões grandes para o guia. 86 testes aprovados; sem nova migration e sem alteração de estoque/finanças. Veja [detalhamento e arquivos](UX-ONBOARDING-0051.md).


## Auditoria financeira — 0.6.0 | 06/11/2026

Consulte [FIN-AUD-006](FINANCIAL-AUDIT-006.md) e [papel do auditor](roles/FINANCIAL-AUDITOR.md). Simulador de preço/custo/trabalho, proteção de ofertas por custo total, precisão do radar, datas locais, perda com custo, vínculo opcional de pagamento de compra e auditoria somente leitura. 114 testes aprovados, zero falhas; verificação de dependências sem vulnerabilidade conhecida reportada. Banco existente preservado: nenhuma divergência nos invariantes executados e 27 entregas com custo incompleto. Produção pública e fechamento contábil continuam pendentes.


## 0.8.0 — Finanças conforme referência visual

07/11/2026: [FIN-UX-008](FINANCE-008.md). Página reformulada com faixa mínima de meta/barra/restante, quatro indicadores consultáveis, recomendação explicável, custos/rosca, calculadora instantânea e gráficos com origem. Motor financeiro preservado; simulações não alteram catálogo ou operações. 141/141 testes aprovados, sintaxe de 62 arquivos validada. Auditoria somente leitura: zero divergências nos invariantes executados e 27 entregas incompletas preservadas. Navegador 320/360/390px sem transbordamento horizontal; integração, meta, privacidade e retorno conferidos em base fictícia. Sem nova migration. Produção continua bloqueada.


07/11/2026 — teste remoto fechado autorizado: HTTPS temporário, banco sintético separado, sessão segura e conta exclusiva. Cadastro público/recuperação/integrações sensíveis bloqueados nesse ambiente; produção continua bloqueada. 143 testes aprovados; sintaxe validada em 66 arquivos. Ver ONLINE-TEST.md.


## Hospedagem privada no Sites — 0.9.0

07/11/2026: [Abrir DoceGestão na nuvem](https://example.com/). Acesso pela conta ChatGPT; funciona com o computador desligado. Aplicação e dados sintéticos persistem em Workers/D1, sem proxy local. Teste privado, não homologado para dados reais. 152 testes aprovados, incluindo nove cenários da adaptação. Fotos/OCR/convites ainda indisponíveis nessa versão. [Entrega, migration, evidências e limites](SITES-009.md).
