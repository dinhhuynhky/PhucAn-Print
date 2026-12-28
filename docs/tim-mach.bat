@echo off
chcp 65001 >nul
title Tim mach Phuc An Print
set "TIMMACH=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText($env:TIMMACH,[Text.Encoding]::UTF8); iex $s.Substring($s.LastIndexOf('::PS::')+6)"
if errorlevel 1 pause
exit /b
::PS::
# Tìm mạch Phúc An Print đang ở trong mạng. Chỉ đọc, không đổi gì trên mạch.
# Mạch được nhận ra nhờ trang /api/update của firmware, nên đổi tên máy in vẫn tìm thấy.
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

function Get-Json($url) {
  try {
    $q = [Net.WebRequest]::Create($url)
    $q.Proxy = $null; $q.Timeout = 3000; $q.ReadWriteTimeout = 3000
    $r = $q.GetResponse()
    try {
      if ($r.ContentType -notlike 'application/json*') { return $null }
      # firmware gửi UTF-8 mà không ghi charset
      return (New-Object IO.StreamReader($r.GetResponseStream(), [Text.Encoding]::UTF8)).ReadToEnd() | ConvertFrom-Json
    } finally { $r.Close() }
  } catch { return $null }
}

# Ba số đầu của từng mạng mà máy tính đang nối, ví dụ 192.168.1
function Get-Nets {
  foreach ($n in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($n.OperationalStatus -ne 'Up' -or $n.NetworkInterfaceType -eq 'Loopback') { continue }
    $p = $n.GetIPProperties()
    if (-not @($p.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' -and "$($_.Address)" -ne '0.0.0.0' }).Count) { continue }
    foreach ($a in $p.UnicastAddresses) {
      if ($a.Address.AddressFamily -eq 'InterNetwork') { "$($a.Address)" -replace '\.\d+$', '' }
    }
  }
}

function Find-Boards($nets) {
  $try = foreach ($net in $nets) {
    foreach ($i in 1..254) {
      $c = New-Object Net.Sockets.TcpClient
      [pscustomobject]@{ IP = "$net.$i"; Client = $c; Task = $c.ConnectAsync("$net.$i", 80) }
    }
  }
  Start-Sleep -Seconds 3
  $open = @($try | Where-Object { $_.Task.Status -eq 'RanToCompletion' } | ForEach-Object { $_.IP })
  foreach ($t in $try) { $t.Client.Close() }
  foreach ($ip in $open) {
    $u = Get-Json "http://$ip/api/update"
    if (-not $u -or -not $u.profile) { continue }
    $s = Get-Json "http://$ip/api/state"
    $w = Get-Json "http://$ip/api/wifi-signal"
    [pscustomobject]@{
      Url = "http://$ip/"; Name = $s.printer.name; Printer = $s.printer.connected; Version = $u.current; Model = $u.model
      Ssid = $w.ssid; Rssi = $w.rssi; PhucAn = "$($u.source)" -like '*/PhucAn-Print/*'
    }
  }
}

$nets = @(Get-Nets | Select-Object -Unique)
while ($true) {
  Write-Host ''
  $found = @()
  if ($nets.Count) {
    Write-Host "Đang tìm mạch trong mạng $(($nets | ForEach-Object { "$_.x" }) -join ', '), chờ khoảng 10 giây..."
    $found = @(Find-Boards $nets)
    if (-not $found.Count) { $found = @(Find-Boards $nets) }   # mạch có thể lỡ một lượt khi sóng yếu
  } else { Write-Host 'Máy tính chưa nối mạng nào.' -ForegroundColor Yellow }

  $k = 0
  foreach ($b in $found) {
    $k++
    Write-Host ''
    Write-Host "  [$k] $($b.Url)" -ForegroundColor Green
    if (-not $b.PhucAn) { Write-Host '      Firmware cùng loại nhưng không phải bản Phúc An' -ForegroundColor Yellow }
    Write-Host "      Tên máy in: $($b.Name)"
    Write-Host "      Bản nạp:    $($b.Model), $($b.Version)"
    if ($b.Ssid) { Write-Host "      Wi-Fi:      $($b.Ssid) ($($b.Rssi) dBm)" }
    Write-Host "      Máy in USB: $(if ($b.Printer) { 'đã nhận' } else { 'chưa nhận' })"
  }
  Write-Host ''
  if ($found.Count) {
    Write-Host 'Gõ số để mở trang của mạch. Enter để quét lại, gõ T để thoát.'
  } else {
    Write-Host 'Không thấy mạch nào.' -ForegroundColor Yellow
    Write-Host ' - Mạch cần có điện, và máy tính phải ở cùng mạng với Wi-Fi mà mạch đang nhớ.'
    Write-Host ' - Mạch không vào được Wi-Fi cũ thì sau khoảng 1 phút sẽ phát PhucAn-Print-XXXX.'
    Write-Host ' - Còn cáp USB thì bấm "Tìm mạch qua cáp USB" trên trang nạp firmware.'
    Write-Host ''
    Write-Host 'Enter để quét lại, gõ T để thoát.'
  }
  Write-Host 'Quét mạng khác thì gõ ba số đầu, ví dụ 192.168.1'
  $a = "$(Read-Host '>')".Trim()
  if ($a -eq 't') { break }
  if ($a -match '^(\d{1,3}\.\d{1,3}\.\d{1,3})(\.\w*)?$') {
    $n = $Matches[1]
    if (@($n -split '\.' | Where-Object { [int]$_ -gt 255 }).Count) { Write-Host 'Địa chỉ mạng không đúng.' -ForegroundColor Yellow } else { $nets = @($n) }
  }
  elseif ($a -match '^\d{1,3}$' -and [int]$a -ge 1 -and [int]$a -le $found.Count) { Start-Process $found[[int]$a - 1].Url }
}
