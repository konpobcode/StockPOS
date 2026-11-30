@echo off
rem Forgot the login password: sets a temporary password (run on the shop computer)
rem Keep this file plain English (ASCII): cmd misreads .bat files that mix chcp 65001 with Thai text.
chcp 65001 >nul
cd /d "%~dp0"
set "BUN=%USERPROFILE%\.bun\bin\bun.exe"
if not exist "%BUN%" set "BUN=bun"
call "%BUN%" --version >nul 2>nul || goto nobun
if not exist node_modules call "%BUN%" install
call "%BUN%" run --silent reset-password
pause
exit /b
:nobun
type "%~dp0scripts\no-bun.txt"
pause
