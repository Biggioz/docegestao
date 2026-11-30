import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
// DPAPI CurrentUser: fora do OneDrive e ligado ao usuário do Windows.
// A saída deste subprocesso é capturada em memória; nunca a registre.
const decryptScript = `$ErrorActionPreference='Stop'; $f=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'DoceGestao/gemini-api-key.dpapi'; $s=ConvertTo-SecureString ([IO.File]::ReadAllText($f)); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }`;
async function decryptWindows() {
  const windowsEnv = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'psmodulepath'),
  );
  const { stdout } = await run(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', decryptScript],
    { env: windowsEnv, windowsHide: true, timeout: 5000, maxBuffer: 4096, encoding: 'utf8' },
  );
  return stdout;
}
export async function loadLocalGeminiKey({
  env = process.env,
  platform = process.platform,
  localAppData = env.LOCALAPPDATA,
  decrypt = decryptWindows,
} = {}) {
  if (env.GEMINI_API_KEY) return 'environment';
  if (env.GEMINI_ENABLED !== 'true') return 'disabled';
  if (platform !== 'win32' || !localAppData) return 'unavailable';
  try {
    const file = path.join(localAppData, 'DoceGestao', 'gemini-api-key.dpapi'),
      stat = await fs.stat(file);
    if (!stat.isFile() || stat.size < 10 || stat.size > 16384) return 'unavailable';
    const key = (await decrypt()).trim();
    if (!/^[A-Za-z0-9._-]{20,512}$/.test(key)) return 'unavailable';
    env.GEMINI_API_KEY = key;
    return 'windows-protected';
  } catch {
    return 'unavailable';
  }
}
