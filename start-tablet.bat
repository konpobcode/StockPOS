@echo off
rem Same as start.bat, but tablets and phones on the same Wi-Fi can open the shop too.
rem Keep this file plain English (ASCII): cmd misreads .bat files that mix chcp 65001 with Thai text.
chcp 65001 >nul
cd /d "%~dp0"
set "HOST=0.0.0.0"
set "BUN=%USERPROFILE%\.bun\bin\bun.exe"
if not exist "%BUN%" set "BUN=bun"
call "%BUN%" --version >/dev/null 2>/dev/null || goto nobun
if not exist node_modules call "%BUN%" install
call "%BUN%" run --silent start
pause
exit /b
:nobun
type "%~dp0scripts\no-bun.txt"
pause
