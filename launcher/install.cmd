@echo off
setlocal
set "HERE=%~dp0"
set "ROOT=%HERE%.."
pushd "%ROOT%" && call npm run build || (popd & exit /b 1)
popd
powershell -NoProfile -Command "$root=(Resolve-Path '%ROOT%').Path; $d=[Environment]::GetFolderPath('Desktop'); $w=New-Object -ComObject WScript.Shell; foreach($n in @(@('Forja',''),@('Detener Forja','--stop'))){ $s=$w.CreateShortcut(\"$d\$($n[0]).lnk\"); $s.TargetPath=\"$env:SystemRoot\System32\wscript.exe\"; $s.Arguments=('\"'+$root+'\launcher\Forja.vbs\" '+$n[1]).Trim(); $s.WorkingDirectory=$root; $s.IconLocation=\"$root\launcher\Forja.ico\"; $s.Save() }; Write-Host \"Listo: accesos directos en $d\"" || exit /b 1
