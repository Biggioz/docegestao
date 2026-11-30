# Execução, recuperação e custo

## Desenvolvimento

`npm ci` instala as versões do lockfile. `npm start` inicia o aplicativo local em 127.0.0.1:3210; `npm run dev` reinicia o servidor após mudanças no código. O navegador deve ser recarregado após mudanças de interface. Não abrir o HTML como arquivo solto: login, banco e permissões dependem do servidor.

Configuração local fica em `.env`, ignorado no controle de versões. Nesta instalação a chave Gemini fica fora do projeto, criptografada por DPAPI em `%LOCALAPPDATA%\DoceGestao\gemini-api-key.dpapi`, carregada somente pelo servidor. Variável de ambiente explícita tem precedência. O frontend não recebe a chave ou credenciais SMTP. Não ative serviços pagos, billing ou domínio para executar esta versão.

Dados, imagens e modelos OCR estão em DATA_DIR (padrão `data`). O banco usa WAL; **não copie apenas o arquivo SQLite enquanto a aplicação estiver gravando**. Use o comando de backup, que faz snapshot consistente com a API do SQLite, ou pare o aplicativo antes de uma cópia completa.

## Recuperar senha local

1. Na entrada, escolha Esqueci minha senha e informe o e-mail cadastrado.
2. A mensagem de desenvolvimento fica em `data/mail/` com o destinatário e link de 20 minutos.
3. Abra o link, escolha outra senha e entre novamente. As sessões anteriores são invalidadas.

Essa pasta contém credenciais temporárias: não exponha, compartilhe ou envie ao controle de versões. A rotina de remoção de e-mails antigos e transporte SMTP real ainda precisa ser homologada antes de produção. SMTP, quando configurado, usa TLS implícito e variáveis SMTP_* / MAIL_FROM. Não haverá envio sem uma solicitação explícita do usuário no fluxo de recuperação.

## Backup e restauração

```powershell
npm run backup
```

O comando imprime o caminho criado em artifacts/backups/. Cada backup tem banco, assets e manifest.json com hashes. Guarde como informação privada. E-mails com tokens locais e modelos OCR não são copiados.

Para restaurar, pare o aplicativo e escolha um **diretório novo**:

```powershell
node scripts/restore.mjs artifacts/backups/ID_DO_BACKUP data-recuperada
```

Verifique a mensagem de sucesso, depois aponte `DATA_DIR=./data-recuperada` no `.env` e inicie o aplicativo. A rotina confere checksums e integridade, preserva auditoria e invalida sessões, resets e links privados antigos. Entre novamente e gere novos links quando necessário. Não há sobrescrita ou exclusão do banco original.

O teste automatizado executa criação, restauração, verificação de arquivos, revogação de sessões e recusa de backup adulterado. Ainda é necessário simular perda completa da máquina e restauração de uma cópia externa criptografada antes do piloto real.

## Gemini opcional

O núcleo inteiro funciona desligado. Há apenas uma rota de dica genérica `/api/public-tip`, autenticada e sem corpo de prompt; ela não analisa dados da empresa. Para experimentar, configure conscientemente GEMINI_ENABLED, GEMINI_API_KEY e GEMINI_MODEL após verificar a elegibilidade gratuita do projeto/modelo. Máximo local de 5 chamadas/dia global, timeout de 5 segundos e fallback local. Não há billing configurado pelo aplicativo.

A revisão 0.4.1 configurou a chave temporária autorizada e validou autenticação real no Google. O modelo gratuito de texto selecionado teve erro/timeout nos testes; o sistema manteve fallback. Nenhuma nota, foto ou dado do negócio foi transmitido. Detalhes em `API-TEST-0041.md`; comportamento do provedor depende do projeto e das condições vigentes.

## OCR local

Tesseract roda em processo isolado no computador; a imagem é lida de arquivo privado. Na primeira leitura, pode baixar o modelo português aberto. A transferência é do modelo para o computador, não da nota para um serviço de OCR. O processo é encerrado em até 45 segundos; falha devolve revisão manual. Resultado é texto sujeito a erro, sem lançamento automático.

Notas de compra reais e taxas de leitura não foram homologadas. O teste de timeout não mede qualidade de reconhecimento. Em ambiente sem internet para baixar o idioma, use XML ou entrada manual. Não interpretar fallback como prova de nota fiscal válida.

## Incidentes e limites

- Se houver suspeita de acesso indevido, pare o servidor local, preserve banco/auditoria, revogue acessos/tokens e revise sessões. Uma resposta operacional completa ainda precisa ser definida para produção.
- Não há jobs de envio, campanhas, cobrança de assinatura, notificação externa ou sincronização de calendário.
- Upload: 5 MB/20 megapixels; saída até 1600px; máximo inicial aproximado de 500 fotos/100 MB por empresa. XML: 1 MB lógico. Rate limits por operação. O banco ainda precisa de quota/retencão e monitoramento de disco.
- O aplicativo não cria backup agendado. Estabeleça frequência e retenção antes de usar dados reais.
- Não iniciar instâncias diferentes apontando a mesma pasta em máquinas ou cópias sincronizadas. OneDrive não é mecanismo de replicação de banco.

## Demonstração e personagem local — 0.4

Para criar o histórico fictício isolado, com a conta de demonstração já existente:

```powershell
node scripts/demo-completo.mjs interface@example.test
```

Selecione **DEMONSTRAÇÃO — DoceGestão Completo** no menu da conta. A rotina não substitui dados se a empresa já existir. Ilustração de exemplo é opcional via `DEMO_AVATAR_FILE` apontando para arquivo autorizado; o arquivo não acompanha o pacote de código.

`AVATAR_LOCAL_ORIGIN` vem vazio. Para ativar geração é necessário configurar e homologar um serviço AUTOMATIC1111 local com API, modelo/licença adequados e endereço literal `http://127.0.0.1:PORTA`. Nada foi instalado automaticamente. Consulte `EXPERIENCE-004.md`. Nunca aponte fotos ao Gemini gratuito ou a serviços externos sem rever privacidade e autorização de custo.

Preferências, imagens pessoais e avisos funcionam sem geração. Imagens antigas/não aplicadas continuam privadas dentro da quota; falta política de retenção. Avisos são internos, consultados a cada minuto quando a página permite, sem push ou garantia de segundo plano. Câmera/contatos/calendário físico dependem de autorização e compatibilidade do aparelho, ainda sem homologação real.

## Caminho para hospedagem (pendente)

Selecionar runtime compatível com Node/Argon2id e armazenamento durável; validar plano gratuito, região, HTTPS, e-mail, segredos, backups e revisão de permissões; avaliar PostgreSQL com RLS e object storage privado. Portar para Sites/Workers requer adaptar o servidor/banco/arquivos: não é possível publicar este processo Node como site estático. Não foi feita implantação nesta etapa, pelos gates técnicos documentados em SECURITY.md.
