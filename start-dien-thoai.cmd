@echo off
setlocal
title HandSpeak - mo tren dien thoai
REM Bam dup file nay, roi quet ma QR hien ra bang camera dien thoai (chung Wi-Fi).

cd /d "%~dp0app"
where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] May chua co Node.js. Hay chay start-handspeak.cmd truoc de cai.
  goto :end
)
chcp 65001 >nul
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo [LOI] Cai thu vien that bai. Kiem tra Internet roi chay lai.
  goto :end
)
echo.
echo Neu Windows hoi ve tuong lua (firewall), hay bam "Allow access" / "Cho phep".
echo.
call npm run phone

:end
echo.
pause
endlocal
