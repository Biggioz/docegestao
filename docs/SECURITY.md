# Segurança e condições para liberação

Estado em 06/11/2026: **desenvolvimento local**. Não houve pentest independente, homologação com empresas reais ou publicação. A configuração bloqueia `NODE_ENV=production` e escuta apenas loopback. Esse bloqueio é deliberado enquanto os itens abaixo estiverem pendentes; não deve ser simplesmente removido para publicar.

## Implementado e coberto por testes

- Argon2id: 64 MiB, 3 passagens, paralelismo 1, sal aleatório de 16 bytes, saída de 32 bytes. Limite de 12–128 caracteres, comparação em tempo constante. Login com usuário inexistente executa derivação equivalente.
- Sessão opaca de 256 bits, apenas hash no banco. Cookie HttpOnly, SameSite=Strict, Secure quando a origem é HTTPS; HTTP sem Secure é exceção exclusiva do desenvolvimento local. Expiração absoluta de 8 horas e inatividade de 30 minutos. Login gera sessão nova; troca de empresa rotaciona a sessão.
- Recuperação com token de 256 bits, hash no banco, 20 minutos, uso único atômico. Solicitar outro invalida o anterior. Redefinição revoga sessões de todas as empresas. Resposta HTTP não revela se o e-mail existe; diferenças temporais de transporte ainda precisam ser avaliadas.
- Origem exata e token CSRF em mutações autenticadas. Host conferido contra APP_ORIGIN para reduzir DNS rebinding. Sem CORS aberto, sem proxy confiado por padrão. Limites persistidos por IP/conta/sessão/operação; uploads/XML/OCR com limites próprios.
- Repositório sempre escopado pela empresa da sessão e membership vigente. Papéis owner/manager/operator/viewer, sem aceitar tenant arbitrário nos dados. Relacionamentos comerciais e imagens são verificados dentro da empresa.
- Auditoria de criação/alteração e eventos sem tokens/senhas; triggers impedem UPDATE/DELETE na trilha pela conexão da aplicação. Auditoria local **não é inviolável por um administrador do arquivo/banco**; persistência externa com retenção é pendência.
- Upload: até 5 MB, JPEG/PNG/WebP, conteúdo decodificado com sharp, 20 megapixels, sem animação, limite de concorrência 2, redução até 1600px, recodificação WebP sem metadados. SVG, HTML, executáveis e formatos desconhecidos bloqueados. Arquivos recebem UUID e não ficam em diretório público. Limite inicial por empresa de 500 imagens/100 MB; chamadas concorrentes podem exceder marginalmente o teto.
- Resumo: token de 256 bits no fragmento da URL, fora do caminho e query enviados ao servidor. Frontend envia no corpo; backend não registra request body/URL/token. Hash, expiração de 48 horas, vínculo empresa/pedido/versão, revogação e aprovação idempotente. Fotos públicas exigem esse token e presença no snapshot daquele pedido. Referrer-Policy=no-referrer e Cache-Control=no-store.
- CSP com recursos locais, sem scripts inline, sem enquadramento, sem objetos/plugins. Valores de usuário escapados na interface; mensagens externas codificadas em URL. Formulários futuros não existem.
- XML limitado, validação sintática, sem DOCTYPE/ENTITY/stylesheet, sem busca remota de QR. OCR local com limite global de concorrência e tempo; falha retorna entrada manual.
- Transações, versão otimista e chave de idempotência para pedidos, recebimento, produção, entrega, pagamentos e perdas. Links/mensagens não guardam tokens no cache de resposta.
- Backup/restauração com checksums, integridade do banco e revogação de acesso anterior.

## Riscos e pendências que impedem produção

Na revisão 0.4: preferências são identificadas por `(tenant_id,user_id)` e possuem versão. `personal_assets` liga imagens pessoais ao usuário na empresa: outra pessoa, outro tenant e catálogo/resumo comercial não podem usá-las. Upload pessoal normaliza até 768 px, sem metadados; original usado na geração não é persistido. Arquivos normalizados ainda ficam no armazenamento privado, inclusive versões não aplicadas: limpeza/retenção e exclusão abrangendo backups precisam de política antes do piloto.

A geração opcional aceita somente endereço literal loopback, instrução fixa, resposta limitada a 8 MB, timeout de 90 segundos, uma execução concorrente e três tentativas por pessoa/24 horas. Serviço ausente mantém upload/ilustração pronta; nenhuma foto vai ao Gemini gratuito. Modelo, licença, isolamento do processo de IA e qualidade real permanecem sem homologação.

Câmera permite apenas a própria origem na Permissions Policy; áudio e localização continuam bloqueados. Acesso é iniciado por ação da pessoa, não por carregamento. Contatos são selecionados/revisados; importação é transacional/idempotente, exige telefone e revisão, limita 100 entradas, ignora duplicados e não autoriza marketing. Consulta automática `/api/notifications` valida sessão/membership, sem prolongar ociosidade. Máscara de valores é privacidade visual, não controle de acesso; os dados autorizados permanecem disponíveis no navegador.

1. **Hospedagem/HTTPS e isolamento:** selecionar infra gratuita que comporte Argon2id, banco e imagens persistentes. Avaliar PostgreSQL/RLS ou provar isolamento do modelo escolhido; normalizar relações críticas e criar migrações completas. Não há validação sob múltiplas instâncias ou alta concorrência.
2. **Identidade:** implementar verificação de e-mail, MFA para administradores, revogação detalhada de sessões, troca autenticada de senha/e-mail e proteção contra abuso de cadastro distribuído. O modo local de recuperação grava e-mail com token em `data/mail`; proteger por permissões do Windows e eliminar mensagens vencidas. SMTP TLS está preparado, mas entrega real não foi homologada.
3. **Computador e dados:** dados/backup não são criptografados pela aplicação em repouso. Validar criptografia de disco, ACLs, OneDrive, retenção e acesso às cópias. Um usuário do sistema com acesso ao diretório pode ler/manipular banco e arquivos. Não colocar segredos em fontes, URLs ou screenshots.
4. **Operação:** monitoramento, alerta de incidentes, recuperação em máquina externa, política de retenção, limites de banco/disco, latência, atualização e segurança de dependências. Upload limitado não substitui análise de antivírus em ambientes de maior risco. Verificar segurança/licenças das dependências antes de cada implantação.
5. **Privacidade/LGPD:** base legal por finalidade, política de privacidade, consentimentos com evidência adequada, minimização/retenção, exportação e exclusão atendendo obrigações legais, processo de incidentes e contratos. Não tratar “marcou a caixa” como solução legal completa.
6. **Links como credenciais de portador:** quem recebe ou encaminha o link pode ver o resumo. Confirmação comprova acesso ao link e aceitação daquela versão, **não identidade civil ou assinatura digital**. Avaliar verificação adicional conforme sensibilidade. Snapshot inclui observações que o usuário escolhe compartilhar: evitar dados pessoais desnecessários.
7. **Negócio:** falta homologar estornos, devoluções, ajustes positivos, revenda, reservas materiais, calendário de capacidade, efeitos tributários, custos fixos/mistos e fechamento financeiro. Cancelamento pago é bloqueado. Não usar como sistema fiscal/contábil oficial.
8. **Qualidade:** ainda faltam testes com microempreendedores, acessibilidade com tecnologia assistiva, navegadores/dispositivos reais, revisão independente de autorização, carga, corrida e recuperação. As provas automatizadas atuais não equivalem a certificação de segurança.

## Gemini e custos

A integração aceita exclusivamente `onboarding`, que é convertido no servidor em prompt público fixo. Não há envio de notas, fotos, contatos, nomes, receitas privadas, margens ou segredos. Nenhum texto livre é encaminhado. Chave apenas no ambiente do servidor, modelo configurável, timeout 5s, máximo local de 5 solicitações/dia global, sem repetição automática. Erro, bloqueio ou esgotamento mantêm dica local e operações determinísticas.

O interruptor vem desligado e nenhum billing foi ativado. O limite local é um freio adicional, **não comprova que o modelo esteja em uma cota gratuita**. Antes de ativar, conferir projeto sem cobrança, modelo disponível, termos e limites no AI Studio. A política foi baseada nos [termos da Gemini API](https://ai.google.dev/gemini-api/terms), na [tabela oficial](https://ai.google.dev/gemini-api/docs/pricing) e nos [limites por projeto](https://ai.google.dev/gemini-api/docs/rate-limits), consultados em 06/11/2026. Não prometer custo zero permanente.

## Gates

| Etapa | Evidência necessária |
| --- | --- |
| Desenvolvimento local | Testes de segurança/transação e dados fictícios, cumpridos parcialmente com as limitações registradas |
| Piloto com dados reais | HTTPS, MFA administrativa, recuperação real, revisão de isolamento, backup externo restaurado, privacidade e suporte |
| Lançamento comercial | Aceites dos dez módulos, testes com usuários, monitoramento, carga, pentest/revisão independente, incidentes e custos sustentáveis |

Não foram contratados serviços nem feita publicação externa nesta entrega.


## Rascunhos e proveniência — 0.5.0

06/11/2026: consultar [registro verificável da entrega 0.5.0](IMPLEMENTATION-005.md). Jornada adaptativa, rascunhos persistentes pessoais (migration 003), referências manuais de preço e receita com custo parcial. 80 testes aprovados; produção continua bloqueada. As menções históricas anteriores sobre rascunhos somente em memória e preço obrigatório foram superadas neste incremento. As demais pendências permanecem.


## Auditoria financeira — 0.6.0 | 06/11/2026

Consulte [FIN-AUD-006](FINANCIAL-AUDIT-006.md) e [papel do auditor](roles/FINANCIAL-AUDITOR.md). Simulador de preço/custo/trabalho, proteção de ofertas por custo total, precisão do radar, datas locais, perda com custo, vínculo opcional de pagamento de compra e auditoria somente leitura. 114 testes aprovados, zero falhas; verificação de dependências sem vulnerabilidade conhecida reportada. Banco existente preservado: nenhuma divergência nos invariantes executados e 27 entregas com custo incompleto. Produção pública e fechamento contábil continuam pendentes.
