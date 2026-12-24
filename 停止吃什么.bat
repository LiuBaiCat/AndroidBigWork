@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
where.exe pwsh.exe >nul 2>&1 && goto run
if exist "%ProgramFiles%\PowerShell\7\pwsh.exe" (
    set "PATH=%ProgramFiles%\PowerShell\7;%PATH%"
    goto run
)
set "runtime=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell"
if exist "%runtime%\pwsh.exe" (
    set "PATH=%runtime%;%PATH%"
    goto run
)
echo 未找到 PowerShell 7，请安装后重试。
set "rc=1"
goto done

:run
echo 正在停止网页和后端服务，MySQL 将继续运行。
pwsh.exe -NoLogo -NoProfile -File "%~dp0scripts\stop-v04.ps1"
set "rc=%errorlevel%"
if not "%rc%"=="0" echo 执行失败，请查看上方错误信息。

:done
popd
pause
exit /b %rc%
