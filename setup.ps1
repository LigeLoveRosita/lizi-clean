param([switch]$Remove)
$ErrorActionPreference = 'Stop'
if (Get-Process -Name 'DSH Desktop' -ErrorAction SilentlyContinue) { throw 'Exit DSH Desktop first.' }
$base = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$profileDir = Join-Path $base 'profiles\desktop'
$manifest = Join-Path $profileDir 'package.json'
$config = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
if ($config.name -ne 'dsh-profile-desktop' -or !$config.dsh.profile.bundles) { throw 'Unexpected DSH profile.' }
$dest = Join-Path $profileDir 'node_modules\lizi-clean'
$files = @('index.js','menu.js','package.json','cordis.patch.yml')
if (Test-Path -LiteralPath $dest) {
  $dir = Get-Item -LiteralPath $dest
  if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected link.' }
  if (!(Test-Path -LiteralPath (Join-Path $dest '.installed-by-lizi-clean'))) { throw 'Existing package detected.' }
}
$bundles = @($config.dsh.profile.bundles | Where-Object { $_ -ne 'lizi-clean' })
if (!$Remove) {
  [IO.Directory]::CreateDirectory($dest) | Out-Null
  New-Item -ItemType File -Path (Join-Path $dest '.installed-by-lizi-clean') -Force | Out-Null
  foreach ($file in $files) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $dest -Force }
  $bundles += 'lizi-clean'
}
$config.dsh.profile.bundles = $bundles
$temp = $manifest + '.' + [guid]::NewGuid().ToString()
[IO.File]::WriteAllText($temp, ($config | ConvertTo-Json -Depth 80), [Text.UTF8Encoding]::new($false))
[IO.File]::Replace($temp,$manifest,($temp + '.bak'))
if ($Remove -and (Test-Path -LiteralPath $dest)) {
  foreach ($file in ($files + '.installed-by-lizi-clean')) {
    $target = Join-Path $dest $file
    if (Test-Path -LiteralPath $target -PathType Leaf) { Remove-Item -LiteralPath $target }
  }
  [IO.Directory]::Delete($dest)
}
Write-Host 'Done. Start DSH Desktop.'
