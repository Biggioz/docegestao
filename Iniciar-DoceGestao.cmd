@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js da serie 24 para abrir o DoceGestao.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Instalando as bibliotecas gratuitas do projeto...
  call npm ci
  if errorlevel 1 (
    echo Nao foi possivel instalar. Confira a conexao e o README.
    pause
    exit /b 1
  )
)
echo Abra http://127.0.0.1:3210 no navegador.
echo Versao local de desenvolvimento. Para encerrar, use Ctrl+C.
call npm start
pause
