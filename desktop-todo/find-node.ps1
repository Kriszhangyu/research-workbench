function Find-WorkbenchNode {
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (-not $node) {
        $runtime = Get-AppxPackage -Name OpenAI.CodexPrimaryRuntime -ErrorAction SilentlyContinue | Sort-Object Version -Descending | Select-Object -First 1
        if ($runtime) { $node = Join-Path $runtime.InstallLocation 'dependencies\node\bin\node.exe' }
    }
    if (-not $node -or -not (Test-Path -LiteralPath $node)) { throw 'Node.js 22+ was not found.' }
    return $node
}
