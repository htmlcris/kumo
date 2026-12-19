# Windows. Ejecutar siempre en un proceso propio con npm run test:visual.
param([ValidateSet('gate','consistency','layout','perf','shoot')][string]$Check = 'gate')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $root
$kit = Join-Path $HOME '.agents\skills\design-taste-frontend'
$profile = Join-Path $root '.taste-skill\kumo-visual'
$script = if ($Check -eq 'layout') { 'assets\layout\check.mjs' } else { "scripts\$Check.mjs" }

# Edge puede volver a iniciarse con otro PID. Usar el binario sin interfaz
# y comprobar el perfil exclusivo de estas pruebas incluso al interrumpirlas.
$paths = @(
    "$root\.taste-skill\browsers\chrome-headless-shell\*\*\chrome-headless-shell.exe"
    "$env:LOCALAPPDATA\ms-playwright\chromium_headless_shell-*\*\chrome-headless-shell.exe"
)
$shell = Get-Item -Path $paths -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$shell) { throw 'Instala Chrome Headless Shell con npx playwright install chromium --only-shell.' }
$env:CHROME_PATH = $shell.FullName

function Stop-KumoVisualBrowser {
    $filter = "Name='chrome-headless-shell.exe' OR Name='msedge.exe'"
    foreach ($proc in Get-CimInstance Win32_Process -Filter $filter) {
        if ($proc.CommandLine -notmatch '--user-data-dir=(?:"([^"]+)"|(\S+))') { continue }
        $dir = ($Matches[1] + $Matches[2]).Replace('/', '\')
        if ($dir -eq $profile -or $dir.StartsWith("$profile\", [StringComparison]::OrdinalIgnoreCase)) {
            Stop-Process -Id $proc.ProcessId -ErrorAction SilentlyContinue
        }
    }
}

New-Item -ItemType Directory -Force -Path $profile | Out-Null
$lock = [IO.File]::Open("$profile.lock", 'OpenOrCreate', 'ReadWrite', 'None')
try {
    Stop-KumoVisualBrowser
    $page = @('out/index.html')
    if ($Check -in 'layout','shoot') { $page = @('--url') + $page }
    & node (Join-Path $kit $script) @page --root out --profile $profile @args
    $result = $LASTEXITCODE
} finally {
    try { Stop-KumoVisualBrowser } finally { $lock.Dispose() }
}
exit $result
