' Lanzador de Forja: se ejecuta con wscript.exe (sin consola).
' Uso: Forja.vbs            -> arranca el servidor si hace falta y abre la ventana
'      Forja.vbs --stop     -> apaga el servidor
Option Explicit
Const URL = "http://127.0.0.1:5180/"
Const FALLBACK = "%USERPROFILE%\forja"

Dim sh, fso, proj, logDir, logFile, i
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

proj = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
If Not fso.FileExists(proj & "\server\index.js") Then proj = sh.ExpandEnvironmentStrings(FALLBACK)
logDir = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Forja"
logFile = logDir & "\forja.log"

Function Http(method, path, ms)
  Dim x
  Http = 0
  On Error Resume Next
  Set x = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  x.setTimeouts ms, ms, ms, ms
  x.open method, URL & path, False
  x.send
  If Err.Number = 0 Then Http = x.status
  On Error GoTo 0
End Function

Function FindNode()
  Dim p, d, c
  FindNode = ""
  c = sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
  If fso.FileExists(c) Then FindNode = c : Exit Function
  For Each d In Split(sh.ExpandEnvironmentStrings("%PATH%"), ";")
    d = Trim(d)
    If Len(d) > 0 Then
      If fso.FileExists(d & "\node.exe") Then FindNode = d & "\node.exe" : Exit Function
    End If
  Next
End Function

If WScript.Arguments.Count > 0 Then
  If WScript.Arguments(0) = "--stop" Then
    If Http("POST", "api/shutdown", 3000) <> 200 And Http("GET", "api/ping", 300) = 200 Then
      MsgBox "No se pudo detener Forja.", vbCritical, "Forja"
    End If
    WScript.Quit 0
  End If
End If

If Http("GET", "api/ping", 300) <> 200 Then
  Dim node, up
  node = FindNode()
  If node = "" Then
    MsgBox "No se encontro Node.js (node.exe). Instala Node.js desde https://nodejs.org y vuelve a abrir Forja.", vbCritical, "Forja"
    WScript.Quit 1
  End If
  If Not fso.FolderExists(logDir) Then fso.CreateFolder logDir
  ' Rotacion: forja.log > 1 MB pasa a forja.log.1 (sustituye al anterior)
  On Error Resume Next
  If fso.FileExists(logFile) Then
    If fso.GetFile(logFile).Size > 1048576 Then
      If fso.FileExists(logFile & ".1") Then fso.DeleteFile logFile & ".1", True
      fso.MoveFile logFile, logFile & ".1"
    End If
  End If
  On Error GoTo 0
  sh.CurrentDirectory = proj
  sh.Run "cmd /c """"" & node & """ server\index.js >> """ & logFile & """ 2>&1""", 0, False
  up = False
  For i = 1 To 200
    WScript.Sleep 50
    If Http("GET", "api/ping", 300) = 200 Then up = True : Exit For
  Next
  If Not up Then
    MsgBox "Forja no pudo arrancar. Revisa el registro:" & vbCrLf & logFile, vbCritical, "Forja"
    WScript.Quit 1
  End If
End If

Dim edge
edge = sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe"
If fso.FileExists(edge) Then
  sh.Run """" & edge & """ --app=" & URL & " --user-data-dir=""" & logDir & "\edge""", 1, False
Else
  sh.Run URL, 1, False
End If
