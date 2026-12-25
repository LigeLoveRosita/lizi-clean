param([switch]$Remove)
$ErrorActionPreference = 'Stop'

function Get-RunningDesktop {
    $sessionId = (Get-Process -Id $PID).SessionId
    Get-Process -Name 'DSH Desktop' -ErrorAction SilentlyContinue |
        Where-Object { $_.SessionId -eq $sessionId }
}

function Read-DesktopProfile {
    $profileConfig = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($profileConfig.name -ne 'dsh-profile-desktop' -or !$profileConfig.dsh.profile.bundles) {
        throw '无法识别 DSH 桌面配置。'
    }
    return $profileConfig
}

$base = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$profileDir = Join-Path $base 'profiles\desktop'
$manifest = Join-Path $profileDir 'package.json'
if (!(Test-Path -LiteralPath $manifest -PathType Leaf)) {
    throw "未找到桌面配置，请先启动一次 DSH Desktop。查找位置 $manifest"
}
Write-Host "DSH 配置目录  $profileDir"
$modules = Join-Path $profileDir 'node_modules'
$dest = Join-Path $modules 'lizi-clean'
$marker = '.installed-by-lizi-clean'
$files = @('index.js','menu.js','package.json','cordis.patch.yml')
$jobId = [guid]::NewGuid().ToString('N')
$stage = Join-Path $modules ".lizi-clean-stage-$jobId"
$previous = Join-Path $modules ".lizi-clean-old-$jobId"
$temp = "$manifest.$jobId"
$mutex = New-Object System.Threading.Mutex($false, 'Local\LiziCleanSetup')
if (!$mutex.WaitOne(0)) { throw '已有安装程序正在运行。' }

function Assert-ManualPackage {
    if (Test-Path -LiteralPath $dest) {
        $dir = Get-Item -LiteralPath $dest -Force
        if (($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            !(Test-Path -LiteralPath (Join-Path $dest $marker) -PathType Leaf)) {
            throw '检测到其他方式安装的 lizi-clean，请通过原安装渠道管理。'
        }
    }
}

function Remove-SetupFiles([string]$folder) {
    if (!(Test-Path -LiteralPath $folder)) { return }
    foreach ($file in ($files + $marker)) {
        $target = Join-Path $folder $file
        if (Test-Path -LiteralPath $target -PathType Leaf) { Remove-Item -LiteralPath $target }
    }
    if (!(Get-ChildItem -LiteralPath $folder -Force)) { [IO.Directory]::Delete($folder) }
    else { Write-Host "已保留其他文件  $folder" }
}

$restart = $false
try {
    $config = Read-DesktopProfile
    Assert-ManualPackage
    if (!$Remove) {
        [IO.Directory]::CreateDirectory($stage) | Out-Null
        foreach ($file in $files) {
            Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $stage
        }
        New-Item -ItemType File -Path (Join-Path $stage $marker) | Out-Null
    }
    $running = @(Get-RunningDesktop)
    if ($running.Count) {
        $paths = @($running | Select-Object -ExpandProperty Path | Sort-Object -Unique)
        if ($paths.Count -ne 1 -or !$paths[0]) { throw '无法确定正在运行的 DSH 路径。' }
        $exe = $paths[0]
        Write-Host "检测到 $exe，正在正常退出，操作完成后自动重启。"
        $helper = Start-Process -FilePath $exe -ArgumentList '--dsh-installer-quit' -PassThru -WindowStyle Hidden
        $deadline = [DateTime]::UtcNow.AddSeconds(60)
        while (!$helper.HasExited -or (Get-RunningDesktop)) {
            if ([DateTime]::UtcNow -ge $deadline) { throw 'DSH 尚未退出，已取消本次修改。请检查 DSH 提示后重试。' }
            Start-Sleep -Milliseconds 300
        }
        $restart = $true
    }

    # DSH may have saved a newer profile during shutdown.
    $config = Read-DesktopProfile
    Assert-ManualPackage
    $bundles = @($config.dsh.profile.bundles | Where-Object { $_ -ne 'lizi-clean' })
    if ($null -eq $config.dependencies) {
        $config | Add-Member -NotePropertyName dependencies -NotePropertyValue ([pscustomobject]@{})
    }
    if ($Remove) {
        $config.dependencies.PSObject.Properties.Remove('lizi-clean')
    } else {
        $package = Get-Content -LiteralPath (Join-Path $stage 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($package.name -ne 'lizi-clean' -or !$package.version) { throw '插件包信息无效。' }
        $config.dependencies | Add-Member -NotePropertyName 'lizi-clean' -NotePropertyValue $package.version -Force
        $bundles += 'lizi-clean'
    }
    $config.dsh.profile.bundles = $bundles
    [IO.File]::WriteAllText($temp, ($config | ConvertTo-Json -Depth 80), [Text.UTF8Encoding]::new($false))
    if (Get-RunningDesktop) { throw 'DSH 在安装期间重新启动，请重试。' }
    if (Test-Path -LiteralPath $dest) { [IO.Directory]::Move($dest,$previous) }
    $placed = $false
    try {
        if (!$Remove) {
            [IO.Directory]::Move($stage,$dest)
            $placed = $true
        }
        [IO.File]::Replace($temp,$manifest,($temp + '.bak'))
    } catch {
        if ($placed) { [IO.Directory]::Move($dest,$stage) }
        if (Test-Path -LiteralPath $previous) { [IO.Directory]::Move($previous,$dest) }
        throw
    }
    Remove-SetupFiles $previous
    if (!$Remove -and !$restart -and !$env:DSH_HOME) {
        $exe = Join-Path $env:LOCALAPPDATA 'Programs\DSH Desktop\DSH Desktop.exe'
        $restart = Test-Path -LiteralPath $exe -PathType Leaf
    }
    if ($Remove) { Write-Host '卸载完成。' } else { Write-Host '安装完成。' }
} finally {
    try {
        if ($restart -and !(Get-RunningDesktop)) {
            Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -WindowStyle Normal
            Write-Host '已重新启动 DSH Desktop。'
        }
    } finally {
        $mutex.ReleaseMutex()
        $mutex.Dispose()
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
        Remove-SetupFiles $stage
    }
}
