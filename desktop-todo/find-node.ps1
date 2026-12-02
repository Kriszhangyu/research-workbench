function Find-WorkbenchNode {
    $candidates = @((Get-Command node.exe -CommandType Application -All -ErrorAction SilentlyContinue).Source)
    $runtimes = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue |
        Sort-Object Version -Descending
    foreach ($runtime in $runtimes) {
        $candidates += Join-Path $runtime.InstallLocation 'dependencies\node\bin\node.exe'
    }
    foreach ($node in $candidates) {
        if (-not $node -or -not (Test-Path -LiteralPath $node -PathType Leaf)) { continue }
        try { $version = & $node --version 2>$null } catch { continue }
        if ($LASTEXITCODE -eq 0 -and $version -match '^v(?<major>\d+)\.' -and [int]$Matches['major'] -ge 22) {
            return $node
        }
    }
    throw 'Node.js 22+ was not found.'
}
