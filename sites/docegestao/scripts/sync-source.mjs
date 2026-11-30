import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve('../..');
fs.mkdirSync('core', { recursive: true });
fs.mkdirSync('web', { recursive: true });
for (const name of [
  'app',
  'config',
  'db',
  'security',
  'domain',
  'operations',
  'references',
  'finance',
  'finance-plan',
  'simple-finance',
  'intelligence',
  'guided',
  'sheet-import',
  'kitchen',
  'energy-profiles',
  'preparation',
  'drafts',
  'preferences',
  'analytics',
])
  fs.copyFileSync(path.join(root, 'src', name + '.js'), path.join('core', name + '.js'));
for (const name of fs.readdirSync(path.join(root, 'web'))) {
  if (/\.(js|css|html|svg|woff2)$/.test(name) && fs.statSync(path.join(root, 'web', name)).isFile())
    fs.copyFileSync(path.join(root, 'web', name), path.join('web', name));
}
if (fs.existsSync(path.join(root, 'web/fonts')))
  fs.cpSync(path.join(root, 'web/fonts'), 'web/fonts', { recursive: true });
let app = fs.readFileSync('web/app.js', 'utf8');
app = app
  .replace('publicEnvironment.onlineTest) content', 'publicEnvironment.sitesHosted) content')
  .replace(
    'Este endereço depende do computador de testes ligado. Não é produção.',
    'Dados salvos na nuvem, independentes deste computador. Ainda não homologado para dados reais.',
  );
app = app.replace(
  'function renderAuth() {',
  `function renderAuth() {
 if(publicEnvironment.sitesHosted){root.innerHTML='<main class="auth-form"><h1>DoceGestão na nuvem</h1><p>Teste privado. Use sua conta ChatGPT.</p><a class="button primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">Entrar com ChatGPT</a></main>';return;}`,
);
app = app.replace(
  "await api('/auth/logout');",
  "const out = await api('/auth/logout'); if(out.signOut){location.assign(out.signOut);return;}",
);
fs.writeFileSync('web/app.js', app);
app = app.replaceAll('Teste online temporário', 'Teste privado na nuvem');
fs.writeFileSync('web/app.js', app);
let frame = fs
  .readFileSync('web/experience.js', 'utf8')
  .replaceAll('Desenvolvimento local', 'Teste privado na nuvem')
  .replaceAll('Versão local · dados neste computador', 'Versão de testes · dados salvos na nuvem');
fs.writeFileSync('web/experience.js', frame);
const index = fs
  .readFileSync('web/index.html', 'utf8')
  .replace(
    /<div class="loading">[\s\S]*?<\/div>/,
    '<div class="loading"><p>Carregando sua confeitaria…</p><p>Seu espaço privado, salvo na nuvem.</p></div>',
  );
fs.writeFileSync('web/index.html', index);
console.log('Interface e módulos existentes sincronizados, sem dados ou segredos.');
