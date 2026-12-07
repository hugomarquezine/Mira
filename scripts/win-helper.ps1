# WinIsland - auxiliar nativo persistente
# Protocolo: cada linha do stdin = "id|comando|arg1|arg2"; resposta = 1 linha JSON {"id":..,"data":..}
param([int]$SelfPid = 0)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false

$src = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'WinNative.cs')
# compila uma vez e guarda a DLL (por versão do código): abrir com o Windows fica mais rápido
$loaded = $false
try {
    $sha = [Security.Cryptography.SHA1]::Create()
    $hash = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($src))[0..7] | ForEach-Object { $_.ToString('x2') })
    $cacheDir = Join-Path $env:LOCALAPPDATA 'WinIsland\native'
    $dll = Join-Path $cacheDir "WinNative-$hash.dll"
    if (-not (Test-Path $dll)) {
        New-Item -ItemType Directory -Force $cacheDir | Out-Null
        Get-ChildItem $cacheDir -Filter 'WinNative-*.dll' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
        Add-Type -TypeDefinition $src -ReferencedAssemblies System.Drawing -Language CSharp -OutputAssembly $dll -OutputType Library
    }
    Add-Type -Path $dll
    $loaded = $true
} catch {}
if (-not $loaded -and -not ('WinNative' -as [type])) { Add-Type -TypeDefinition $src -ReferencedAssemblies System.Drawing -Language CSharp }
[WinNative]::Init()

function Reply($id, $json) {
    if ($null -eq $json -or $json -eq '') { $json = 'null' }
    [Console]::Out.WriteLine('{"id":' + $id + ',"data":' + $json + '}')
    [Console]::Out.Flush()
}
function Str($s) { if ($null -eq $s) { 'null' } else { ConvertTo-Json -Compress ([string]$s) } }
function Bool($b) { if ($b) { 'true' } else { 'false' } }

# Logo oficial de um app da Store a partir do AUMID ("PackageFamilyName!AppId")
function Get-UwpIcon([string]$aumid) {
    if (-not $aumid -or $aumid -notmatch '!') { return $null }
    $pfn, $appId = $aumid.Split('!', 2)
    $pkg = Get-AppxPackage -Name ($pfn.Split('_')[0]) -ErrorAction SilentlyContinue | Where-Object { $_.PackageFamilyName -eq $pfn } | Select-Object -First 1
    if (-not $pkg) { return $null }
    $root = $pkg.InstallLocation
    [xml]$m = Get-Content -Raw -Encoding UTF8 (Join-Path $root 'AppxManifest.xml')
    $app = @($m.Package.Applications.Application) | Where-Object { $_.Id -eq $appId } | Select-Object -First 1
    if (-not $app) { $app = @($m.Package.Applications.Application)[0] }
    $ve = $app.VisualElements
    foreach ($logo in @($ve.Square44x44Logo, $ve.Square150x150Logo, $m.Package.Properties.Logo)) {
        if (-not $logo) { continue }
        $dir = Join-Path $root (Split-Path $logo)
        $base = [IO.Path]::GetFileNameWithoutExtension($logo)
        $files = Get-ChildItem -Path $dir -Filter "$base*.png" -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch 'contrast' }
        if (-not $files) { continue }
        # fundo escuro: prefere a versao sem "placa" (unplated), 48-96px; senao a maior escala
        $best = $files | Sort-Object @{ Expression = {
            $n = $_.Name; $s = 0
            if ($n -match 'altform-unplated') { $s += 1000 } elseif ($n -match 'altform-lightunplated') { $s -= 500 }
            if ($n -match 'targetsize-(\d+)') { $t = [int]$Matches[1]; if ($t -ge 48 -and $t -le 96) { $s += 500 + $t } else { $s += [math]::Min($t, 256) } }
            elseif ($n -match 'scale-(\d+)') { $s += [int]$Matches[1] }
            $s } } -Descending | Select-Object -First 1
        $bytes = [IO.File]::ReadAllBytes($best.FullName)
        return 'data:image/png;base64,' + [Convert]::ToBase64String($bytes)
    }
    return $null
}

Reply 0 '"ready"'

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim([char]0xFEFF, [char]32, [char]13)
    $p = $line.Split('|')
    $id = 0
    if (-not [int]::TryParse($p[0], [ref]$id)) { continue }
    $cmd = $p[1]
    try {
        switch ($cmd) {
            'state'      { Reply $id ([WinNative]::State([uint32]$SelfPid)) }
            'why'        { Reply $id (Str ([WinNative]::Why([long]$p[2]))) }
            'activate'   { Reply $id (Bool ([WinNative]::Activate([long]$p[2]))) }
            'minimize'   { Reply $id (Bool ([WinNative]::Minimize([long]$p[2]))) }
            'unhide'     { Reply $id (Bool ([WinNative]::Unhide([long]$p[2]))) }
            'close'      { Reply $id (Bool ([WinNative]::Close([long]$p[2]))) }
            'reveal'     { Reply $id (Bool ([WinNative]::Reveal([long]$p[2]))) }
            'key'        { [WinNative]::Key([int]$p[2]); Reply $id 'true' }
            'combo'      { [WinNative]::Combo([int]$p[2], [int]$p[3]); Reply $id 'true' }
            'fileicon'   { Reply $id (Str ([WinNative]::FileIcon($p[2], [int]$p[3], [int]$p[4]))) }
            'winicon'    { Reply $id (Str ([WinNative]::WindowIcon([long]$p[2]))) }
            'getautohide'{ Reply $id ([string][WinNative]::GetAutoHide()) }
            'setautohide'{ [WinNative]::SetAutoHide($p[2] -eq '1'); Reply $id 'true' }
            'taskbar'    { [WinNative]::ShowTaskbar($p[2] -eq 'show'); Reply $id 'true' }
            'taskbarvis' { Reply $id (Bool ([WinNative]::TaskbarVisible())) }
            'trayinfo'   { Reply $id ([WinNative]::TrayInfo()) }
            'recycleinfo'  { Reply $id ([WinNative]::RecycleInfo()) }
            'recycleempty' { Reply $id (Bool ([WinNative]::EmptyRecycle())) }
            'taskbarexists' { Reply $id (Bool ([WinNative]::TaskbarExists())) }
            'appbar'     { Reply $id ([WinNative]::AppBar([long]$p[2], [int]$p[3])) }
            'appbarrm'   { [WinNative]::AppBarRemove([long]$p[2]); Reply $id 'true' }
            'uwpicon'    { Reply $id (Str (Get-UwpIcon $p[2])) }
            default      { Reply $id 'null' }
        }
    } catch {
        [Console]::Out.WriteLine('{"id":' + $id + ',"error":' + (ConvertTo-Json -Compress $_.Exception.Message) + '}')
        [Console]::Out.Flush()
    }
}
