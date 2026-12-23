@echo off
setlocal
REM 在 Windows 原生 GPU（Vulkan / D3D12）下启动《墨空》Godot 4 第一幕垂直切片
set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..\..") do set "ROOT=%%~fI"
set "GODOT_EXE=%USERPROFILE%\AppData\Local\Godot4\Godot_v4.8-stable_win64.exe"
if not exist "%GODOT_EXE%" set "GODOT_EXE=\\wsl.localhost\Ubuntu\home\%USERNAME%\.local\bin\godot4-win\Godot_v4.8-stable_win64.exe"

if not exist "%GODOT_EXE%" (
  echo 未找到 Godot_v4.8-stable_win64.exe，请先放入 %USERPROFILE%\AppData\Local\Godot4\ 或手动用 Godot 4.8 打开 "%ROOT%\godot\project.godot"。
  pause
  exit /b 1
)

echo 正在使用 Windows 原生 Godot 4.8 启动《墨空》第一幕垂直切片...
"%GODOT_EXE%" --path "%ROOT%\godot" %*
