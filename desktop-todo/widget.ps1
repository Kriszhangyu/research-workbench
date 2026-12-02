param([Parameter(Mandatory = $true)][string]$Node, [switch]$SelfTest)
$ErrorActionPreference = 'Stop'
$local = if ($env:WORKBENCH_TODO_HOME) { $env:WORKBENCH_TODO_HOME } else { Join-Path $env:LOCALAPPDATA 'ResearchWorkbenchTodo' }
$files = @('widget.cs', 'widget-support.cs', 'widget-views.cs', 'widget-edit.cs') | ForEach-Object { Join-Path $PSScriptRoot $_ }
$icon = Join-Path $PSScriptRoot 'todo.ico'
$manifest = Join-Path $PSScriptRoot 'widget.manifest'
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $parts = foreach ($file in ($files + $icon + $manifest)) {
        $hash = $sha.ComputeHash([IO.File]::ReadAllBytes($file))
        [BitConverter]::ToString($hash, 0, 8).Replace('-', '')
    }
    $cacheKey = $parts -join '-'
} finally { $sha.Dispose() }
$binaryFolder = Join-Path $local "widget-bin\$cacheKey"
$binary = Join-Path $binaryFolder 'ResearchWorkbenchTodo.exe'
if (-not (Test-Path -LiteralPath $binary -PathType Leaf)) {
    New-Item -ItemType Directory -Path $binaryFolder -Force | Out-Null
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) { $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
    if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) { throw '找不到 Windows 自带的 .NET Framework 编译器。' }
    $temporary = Join-Path $binaryFolder ("build-" + [Guid]::NewGuid().ToString('N') + '.exe')
    try {
        & $compiler /nologo /target:winexe /optimize+ /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll "/win32icon:$icon" "/win32manifest:$manifest" "/out:$temporary" $files
        if ($LASTEXITCODE -ne 0) { throw '无法构建科研工作台桌面 Todo。' }
        try { [IO.File]::Move($temporary, $binary) }
        catch [IO.IOException] { if (-not (Test-Path -LiteralPath $binary -PathType Leaf)) { throw } }
    } finally {
        if (Test-Path -LiteralPath $temporary -PathType Leaf) { Remove-Item -LiteralPath $temporary }
    }
}
$bridge = Join-Path $PSScriptRoot 'bridge.mjs'
$arguments = @(('"' + $Node + '"'), ('"' + $bridge + '"'))
$processInfo = New-Object Diagnostics.ProcessStartInfo
$processInfo.FileName = $binary
$processInfo.Arguments = $arguments -join ' '
$processInfo.UseShellExecute = $false
$processInfo.CreateNoWindow = $true
if ($SelfTest) {
    $isolated = Join-Path ([IO.Path]::GetTempPath()) ("research-workbench-widget-test-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $isolated | Out-Null
    $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $probe.Start()
    try { $port = $probe.LocalEndpoint.Port } finally { $probe.Stop() }
    $report = Join-Path $isolated 'result.txt'
    $processInfo.Arguments = ($arguments + ('"' + $report + '"')) -join ' '
    $processInfo.EnvironmentVariables['WORKBENCH_TODO_HOME'] = $isolated
    $processInfo.EnvironmentVariables['WORKBENCH_TODO_PORT'] = [string]$port
    $process = [Diagnostics.Process]::Start($processInfo)
    try {
        $process.WaitForExit()
        if (Test-Path -LiteralPath $report) { Get-Content -LiteralPath $report -Encoding UTF8 }
        if ($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $report)) { throw '桌面 Todo 自检失败。' }
        Join-Path $isolated 'result.png'
    } finally { $process.Dispose() }
    return
}
[Diagnostics.Process]::Start($processInfo).Dispose()
