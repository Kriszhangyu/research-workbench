param([switch]$Mcp, [switch]$SelfTest)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'find-node.ps1')
$node = Find-WorkbenchNode
if ($Mcp) { & $node (Join-Path $PSScriptRoot 'mcp.mjs'); exit $LASTEXITCODE }
& (Join-Path $PSScriptRoot 'widget.ps1') -Node $node -SelfTest:$SelfTest
