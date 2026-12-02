param([switch]$Mcp, [switch]$SelfTest)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'find-node.ps1')
$node=Find-WorkbenchNode
if($Mcp){ & $node (Join-Path $PSScriptRoot 'mcp.mjs'); exit $LASTEXITCODE }
$widget=Join-Path $PSScriptRoot 'widget.ps1'
if($SelfTest){ & $widget -Node $node -SelfTest; exit }
$windowsPowerShell=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
Start-Process -FilePath $windowsPowerShell -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-Sta','-File',('"'+$widget+'"'),'-Node',('"'+$node+'"')) -WindowStyle Hidden
