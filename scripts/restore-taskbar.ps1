# WinIsland - devolve a barra de tarefas do Windows ao estado original.
#  -WaitPid N : modo vigia. Espera o WinIsland (pid N) fechar e, se ele nao restaurou sozinho, restaura.
#  sem args   : restaura agora (usado pelo RESTAURAR_BARRA.bat).
param([int]$WaitPid = 0, [string]$StateDir = '')

# processos criados pelo WMI nao recebem as variaveis do usuario: a pasta vem por argumento
$dir = if ($StateDir) { $StateDir } else { Join-Path $env:APPDATA 'WinIsland' }
$stateFile = Join-Path $dir 'taskbar-state.json'
$logFile = Join-Path $dir 'vigia.log'
function Log($m) { try { Add-Content -Path $logFile -Value ("{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $m) -Encoding UTF8 } catch { } }

try {
    if ($WaitPid -gt 0) {
        Log "vigia iniciado, aguardando pid $WaitPid"
        $proc = $null
        try { $proc = [System.Diagnostics.Process]::GetProcessById($WaitPid) } catch { }
        if ($null -ne $proc) { $proc.WaitForExit() }
        Start-Sleep -Milliseconds 700
        if (-not (Test-Path $stateFile)) { Log 'app fechou e ja tinha restaurado a barra'; exit 0 }
        Log 'app fechou sem restaurar: restaurando'
    }

    $orig = 0
    if (Test-Path $stateFile) {
        try { $orig = [int](Get-Content -Raw $stateFile | ConvertFrom-Json).origAutoHide } catch { $orig = 0 }
    }

    $src = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'WinNative.cs')
    if (-not ('WinNative' -as [type])) { Add-Type -TypeDefinition $src -ReferencedAssemblies System.Drawing -Language CSharp }
    [WinNative]::Init()
    [WinNative]::SetAutoHide($orig -eq 1)
    [WinNative]::ShowTaskbar($true)
    Remove-Item $stateFile -Force -ErrorAction SilentlyContinue
    Log "barra restaurada (auto-ocultar = $orig)"
    Write-Output "Barra do Windows restaurada (auto-ocultar = $orig)."
} catch {
    Log ("ERRO: " + $_.Exception.Message)
    throw
}
