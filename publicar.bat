@echo off
REM ==========================================================================
REM  PUBLICAR LA WEB - doble clic aqui.
REM
REM  Sube a GitHub los cambios de esta carpeta (fotos, textos, proyectos).
REM  GitHub reconstruye la web y la publica sola en unos minutos
REM  (.github/workflows/deploy.yml). No hace falta tener Node instalado,
REM  solo Git: https://git-scm.com/download/win
REM ==========================================================================
setlocal
cd /d "%~dp0"
title Publicar lauratrejos.com

echo.
echo  ==============================================
echo    Publicar lauratrejos.com
echo  ==============================================
echo.

REM --- 1. Git instalado y carpeta conectada a GitHub ------------------------
where git >nul 2>nul
if errorlevel 1 (
  echo  [!] Git no esta instalado.
  echo      Descargalo de https://git-scm.com/download/win
  echo      ^(instalalo con las opciones por defecto^) y vuelve a probar.
  echo.
  pause
  exit /b 1
)

if not exist ".git" (
  echo  [!] Esta carpeta no esta conectada a GitHub todavia.
  echo      Pidele a Joel que la configure.
  echo.
  pause
  exit /b 1
)

REM --- 2. Nombre para firmar los cambios (solo la primera vez) -------------
git config user.name >nul 2>nul
if errorlevel 1 (
  echo  Primera vez: Git necesita un nombre y un email para firmar los cambios.
  echo  Usa el mismo email que tu cuenta de GitHub.
  echo.
  set /p GIT_NAME=  Tu nombre:
  set /p GIT_EMAIL=  Tu email:
)
if defined GIT_NAME git config --global user.name "%GIT_NAME%"
if defined GIT_EMAIL git config --global user.email "%GIT_EMAIL%"

REM --- 3. GitHub no acepta ficheros de mas de 100 MB ------------------------
powershell -NoProfile -Command "$big = Get-ChildItem -Recurse -File -Path proyectos, assets, content -ErrorAction SilentlyContinue | Where-Object Length -gt 95MB; if ($big) { $big | ForEach-Object { Write-Host ('      ' + $_.FullName.Substring((Get-Location).Path.Length + 1) + '  (' + [math]::Round($_.Length / 1MB) + ' MB)') }; exit 1 }"
if errorlevel 1 (
  echo.
  echo  [!] Estos ficheros pesan demasiado ^(GitHub no acepta mas de 100 MB^).
  echo      Para videos, mejor subirlos a YouTube o Vimeo y poner el enlace
  echo      en project.md. No se ha publicado nada.
  echo.
  pause
  exit /b 1
)

REM --- 4. Guardar los cambios nuevos (si los hay) -----------------------------
git add -A 2>nul
git diff --cached --quiet
if errorlevel 1 (
  echo  Cambios que se van a publicar:
  echo.
  git -c core.quotepath=false status --short
  echo.
  for /f "usebackq delims=" %%T in (`powershell -NoProfile -Command "Get-Date -Format 'yyyy-MM-dd HH:mm'"`) do set STAMP=%%T
)
if defined STAMP git commit -q -m "Actualizacion de la web (%STAMP%)"
if errorlevel 1 (
  echo  [!] No se han podido guardar los cambios. Avisa a Joel.
  echo.
  pause
  exit /b 1
)

REM --- 5. Hay algo pendiente de subir? (incluye intentos anteriores fallidos)
echo  Conectando con GitHub...
git fetch -q origin
if errorlevel 1 (
  echo.
  echo  [!] No se puede conectar con GitHub. Revisa la conexion a internet y
  echo      vuelve a probar. Tus cambios estan guardados.
  echo.
  pause
  exit /b 1
)
set AHEAD=0
for /f %%N in ('git rev-list --count origin/main..HEAD') do set AHEAD=%%N
if "%AHEAD%"=="0" (
  echo.
  echo  No hay cambios nuevos que publicar.
  echo.
  pause
  exit /b 0
)

echo  Comprobando si hay cambios de Joel en GitHub...
git pull -q --rebase origin main
if errorlevel 1 (
  git rebase --abort >nul 2>nul
  echo.
  echo  [!] Tus cambios chocan con otros que ya estaban en GitHub.
  echo      No se ha perdido nada, pero no se ha publicado. Avisa a Joel.
  echo.
  pause
  exit /b 1
)

echo  Subiendo a GitHub ^(con fotos nuevas puede tardar un rato^)...
echo  La primera vez se abrira el navegador para iniciar sesion en GitHub.
echo.
git push origin HEAD:main
if errorlevel 1 (
  echo.
  echo  [!] No se ha podido subir. Revisa la conexion a internet y vuelve a
  echo      probar. Si sigue fallando, avisa a Joel. Tus cambios estan
  echo      guardados y se subiran la proxima vez.
  echo.
  pause
  exit /b 1
)

REM --- 6. Listo ---------------------------------------------------------------
for /f "usebackq delims=" %%U in (`git remote get-url origin`) do set REPO=%%U
set REPO=%REPO:.git=%
echo.
echo  ==============================================
echo    Subido. La web se actualizara en 2-5 minutos.
echo  ==============================================
echo.
echo  Para ver el progreso: %REPO%/actions
echo  ^(verde = publicada, rojo = algo ha fallado, avisa a Joel^)
echo.
pause
