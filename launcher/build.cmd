@echo off
setlocal
set "HERE=%~dp0"
set "ROOT=%HERE%.."
set "CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
set "ICON="
if exist "%HERE%Forja.ico" set "ICON=/win32icon:"%HERE%Forja.ico""

"%CSC%" /nologo /target:winexe /out:"%HERE%Forja.exe" %ICON% /reference:System.Windows.Forms.dll "%HERE%Forja.cs" || exit /b 1
pushd "%ROOT%" && call npm run build || (popd & exit /b 1)
popd

for /f "usebackq delims=" %%D in (`powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"`) do set "DESK=%%D"
copy /y "%HERE%Forja.exe" "%DESK%\Forja.exe" >nul || exit /b 1
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%DESK%\Detener Forja.lnk'); $s.TargetPath='%DESK%\Forja.exe'; $s.Arguments='--stop'; $s.WorkingDirectory='%ROOT%'; $s.IconLocation='%DESK%\Forja.exe'; $s.Save()" || exit /b 1
echo Listo: %DESK%\Forja.exe y "Detener Forja.lnk"
