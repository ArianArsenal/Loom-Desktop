# Adds or removes Loom's folder in the user's PATH, so `loom` works in any new terminal.
# Reads the raw registry value so entries like %USERPROFILE%\bin are kept as they are.
param([Parameter(Mandatory)][ValidateSet('add', 'remove')][string]$Action, [Parameter(Mandatory)][string]$Dir)

$key = Get-Item 'HKCU:\Environment'
$raw = $key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
$dirNorm = $Dir.TrimEnd('\')
$parts = @($raw -split ';' | Where-Object { $_ -ne '' -and $_.TrimEnd('\') -ne $dirNorm })
if ($Action -eq 'add') { $parts += $dirNorm }
Set-ItemProperty -Path 'HKCU:\Environment' -Name 'Path' -Value ($parts -join ';') -Type ExpandString
# Tell open programs (Explorer, new terminals) that the environment changed
[Environment]::SetEnvironmentVariable('LOOM_INSTALL_REFRESH', '1', 'User')
[Environment]::SetEnvironmentVariable('LOOM_INSTALL_REFRESH', $null, 'User')
