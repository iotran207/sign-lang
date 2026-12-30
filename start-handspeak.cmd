@echo off
setlocal EnableExtensions
title HandSpeak - khoi dong
REM ============================================================
REM  HandSpeak: cai thu vien va chay app. Bam dup file nay, trinh
REM  duyet tu mo app tren may tinh nay (http://localhost:5173).
REM  Lan dau can Internet (tai Node.js + thu vien, vai phut).
REM ============================================================

cd /d "%~dp0app"
if errorlevel 1 (
  echo [LOI] Khong tim thay thu muc "app" canh file nay.
  goto :fail
)

echo.
echo === 1/4  Kiem tra Node.js ===
call :check_node
if errorlevel 1 (
  echo Chua co Node.js 20.19+ ^(hoac ban cu qua^). Dang cai Node.js LTS bang winget...
  where winget >nul 2>nul
  if errorlevel 1 (
    echo [LOI] May khong co winget. Hay cai Node.js LTS tu https://nodejs.org roi chay lai file nay.
    goto :fail
  )
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  set "PATH=%ProgramFiles%\nodejs;%APPDATA%\npm;%PATH%"
  call :check_node
  if errorlevel 1 (
    echo [LOI] Cai Node.js xong nhung chua dung duoc. Dong cua so nay va chay lai file.
    goto :fail
  )
)
for /f "delims=" %%v in ('node -v') do echo Node.js %%v - OK

echo.
echo === 2/4  API key cho tro thu AI (DeepSeek) ===
if exist ".env.local" (
  echo Da co app\.env.local - giu nguyen.
) else (
  echo Chua co file app\.env.local.
  echo Dan DeepSeek API key vao day roi Enter. Bo trong + Enter neu khong dung AI
  echo ^(app van nhan dien ky hieu tay, chi tat nut "Noi giup minh"^).
  set "DSKEY="
  set /p "DSKEY=API key: "
  echo Dan ElevenLabs API key ^(giong doc de thuong^). Bo trong + Enter neu dung giong cua may.
  set "ELKEY="
  set /p "ELKEY=ElevenLabs API key: "
  echo Dan Voice ID cua giong da chon tren ElevenLabs. Bo trong + Enter neu khong dung.
  set "ELVOICE="
  set /p "ELVOICE=Voice ID: "
  call :write_env
)

echo.
echo === 3/4  Cai thu vien ===
if exist "node_modules\vite\package.json" (
  echo Thu vien da co san - bo qua. ^(Xoa thu muc app\node_modules neu muon cai lai.^)
) else (
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    echo [LOI] Cai thu vien that bai. Kiem tra Internet roi chay lai.
    goto :fail
  )
)

echo.
echo === 4/4  Chay app ===
echo - Trinh duyet se tu mo. Bam "Cho phep" khi duoc hoi dung camera.
echo - Dung app: bam Ctrl+C trong cua so nay.
echo.
if defined HANDSPEAK_DRYRUN (
  echo [DRYRUN] bo qua buoc chay app
  goto :end
)
call npm run dev -- --port 5173 --open
goto :end

:check_node
where node >nul 2>nul || exit /b 1
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>=24||(a===22&&b>=13)||(a===20&&b>=19)?0:1)"
exit /b %errorlevel%

:write_env
if "%DSKEY%"=="" (
  >".env.local" echo VITE_DEEPSEEK_API_KEY=
  echo Bo qua - tro thu AI se tat. Muon bat sau: sua file app\.env.local roi chay lai.
) else (
  >".env.local" echo VITE_DEEPSEEK_API_KEY=%DSKEY%
  echo Da luu key vao app\.env.local ^(file nay khong duoc dua len git^).
)
>>".env.local" echo VITE_ELEVENLABS_API_KEY=%ELKEY%
>>".env.local" echo VITE_ELEVENLABS_VOICE_ID=%ELVOICE%
exit /b 0

:fail
echo.
pause
exit /b 1

:end
echo.
pause
endlocal
