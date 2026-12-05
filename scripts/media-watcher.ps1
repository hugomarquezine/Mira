# WinIsland - media watcher
# Le a sessao de midia atual do Windows (GlobalSystemMediaTransportControls)
# e imprime 1 linha JSON a cada ~2s. Capa (thumbnail) so e enviada quando muda.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $null = $netTask.Wait(3000)
    if (-not $netTask.IsCompleted) { throw 'timeout' }
    $netTask.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

function Emit($obj) {
    [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 3))
    [Console]::Out.Flush()
}

try {
    $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch {
    Emit @{ ok = $false; error = "GSMTC indisponivel: $($_.Exception.Message)" }
    exit 1
}

# O PowerShell nao enxerga os metodos do stream WinRT direto: converte para stream .NET por reflexao
$asStreamForRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))

function Read-Thumb($ref) {
    if ($null -eq $ref) { return $null }
    try {
        $stream = Await ($ref.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        $net = $asStreamForRead.Invoke($null, @($stream))
        $ms = New-Object System.IO.MemoryStream
        $net.CopyTo($ms)
        $net.Dispose()
        $bytes = $ms.ToArray()
        if ($bytes.Length -lt 16 -or $bytes.Length -gt 4MB) { return $null }
        $type = 'image/png'
        if ($bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) { $type = 'image/jpeg' }
        elseif ($bytes[0] -eq 0x52 -and $bytes[1] -eq 0x49) { $type = 'image/webp' }
        return "data:$type;base64," + [Convert]::ToBase64String($bytes)
    } catch { return $null }
}

$lastKey = ''
$tick = 0
while ($true) {
    $out = @{ ok = $true; active = $false }
    try {
        $s = $mgr.GetCurrentSession()
        if ($null -ne $s) {
            $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $pb = $s.GetPlaybackInfo()
            $out.active = $true
            $out.title = [string]$p.Title
            $out.artist = [string]$p.Artist
            $out.album = [string]$p.AlbumTitle
            $out.status = [string]$pb.PlaybackStatus
            $out.app = [string]$s.SourceAppUserModelId
            try {
                $tl = $s.GetTimelineProperties()
                $dur = ($tl.EndTime - $tl.StartTime).TotalSeconds
                $pos = ($tl.Position - $tl.StartTime).TotalSeconds
                # a posicao e de quando o player atualizou pela ultima vez: projeta ate agora
                if ($out.status -eq 'Playing' -and $tl.LastUpdatedTime.Year -gt 2000) {
                    $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds
                }
                if ($dur -gt 1) { $out.dur = [math]::Round($dur, 2); $out.pos = [math]::Round([math]::Min([math]::Max($pos, 0), $dur), 2) }
            } catch { }
            $key = "$($out.app)|$($out.title)|$($out.artist)"
            # reenvia a capa quando a faixa muda (e a cada ~20s, porque o Chrome as vezes so publica a capa depois)
            if ($key -ne $lastKey -or ($tick % 10) -eq 0) {
                $out.thumb = Read-Thumb $p.Thumbnail
                $out.thumbKey = $key
                $lastKey = $key
            }
        } else {
            $lastKey = ''
        }
    } catch {
        $out.ok = $false
        $out.error = $_.Exception.Message
    }
    Emit $out
    $tick++
    Start-Sleep -Milliseconds 2000
}
