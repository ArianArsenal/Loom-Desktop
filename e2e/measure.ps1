# Memory and idle CPU of a running Loom (the app + its WebView2 processes).
# Usage: powershell -File e2e/measure.ps1   (with Loom open and left alone)
$loom = Get-Process loom-app -ErrorAction Stop | Select-Object -First 1
$web = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -match 'loom' }
$ids = @($loom.Id) + @($web | ForEach-Object ProcessId)
$procs = $ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }
$private = ($procs | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB
$t0 = ($procs | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum
Start-Sleep -Seconds 10
$t1 = ($ids | ForEach-Object { (Get-Process -Id $_ -ErrorAction SilentlyContinue).TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum
"Processes: {0} (loom + {1} WebView2)" -f $ids.Count, ($ids.Count - 1)
"Memory (private): {0:N0} MB" -f $private
"Idle CPU: {0:N2}% of one core (10 s)" -f (($t1 - $t0) / 100)
