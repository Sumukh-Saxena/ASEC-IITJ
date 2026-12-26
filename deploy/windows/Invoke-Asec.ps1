[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('testing','staging','production')][string]$Environment,
    [Parameter(Mandatory)][ValidateSet(
        'Health','Validate','Initialize','Start','Stop','Reset','ExportAndroid','Build','Install',
        'Metro','DatabaseStatus','Backup','Migrate','Recover','RosterCheck','RosterImport','Switch'
    )][string]$Action,
    [string]$LocalRoot = 'D:\ASEC-Local',
    [string]$Edition,
    [string]$FromEdition,
    [string]$ConfirmEdition,
    [string]$Roster,
    [string]$Verticals,
    [string]$BackupFile,
    [string]$RestoreTo,
    [string]$Serial,
    [ValidateSet('arm64-v8a','armeabi-v7a','x86','x86_64')][string]$Abi,
    [switch]$CompileOnly,
    [switch]$Offline,
    [switch]$ShortPath,
    [switch]$AdbReverse,
    [switch]$DryRun,
    [switch]$AllowProduction
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
if ($Action -eq 'Reset' -and $Environment -ne 'testing') { throw 'Only synthetic testing can be reset.' }
if ($CompileOnly -and $Environment -ne 'staging') { throw 'Compile-only mode requires staging.' }
if ($CompileOnly -and $Action -notin @('ExportAndroid','Build')) {
    throw 'Compile-only mode is available only for Android export or build.'
}
if ($DryRun -and $Action -notin @('Backup','Migrate')) {
    throw 'Dry-run mode is available only for backup or migration.'
}
if ($Environment -eq 'production' -and !$AllowProduction -and
    !($Action -eq 'Migrate' -and $DryRun) -and
    $Action -in @('Initialize','Start','Migrate','Recover','RosterImport','Switch')) {
    throw 'This production operation requires -AllowProduction.'
}
if ($AdbReverse -and ($Environment -ne 'testing' -or $Action -notin @('Start','Stop'))) {
    throw 'ADB reverse is available only when starting or stopping synthetic testing.'
}
if ($Action -eq 'Metro' -and $Environment -ne 'testing') { throw 'Metro requires synthetic testing.' }
if ($Abi -and ($Environment -ne 'testing' -or $Action -ne 'Build')) {
    throw 'An ABI override is available only for synthetic builds.'
}

if (!$Edition) { $Edition = @{testing='testing'; staging='asec-staging'; production='fest2027'}[$Environment] }
if ($Edition -cnotmatch '^[a-z0-9][a-z0-9._-]{0,63}$' -or
    ($Environment -eq 'testing' -and $Edition -ne 'testing')) { throw 'Invalid deployment edition.' }
if ($Action -eq 'Switch' -and ($Environment -ne 'production' -or
    $FromEdition -cnotmatch '^[a-z0-9][a-z0-9._-]{0,63}$' -or $FromEdition -eq $Edition)) {
    throw 'Switch requires two distinct production editions and -FromEdition.'
}

$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$python = Join-Path $repo '.venv\Scripts\python.exe'
$LocalRoot = [IO.Path]::GetFullPath($LocalRoot)
$deployments = Join-Path $LocalRoot 'deployments'
$root = if ($Environment -eq 'testing') { Join-Path $LocalRoot 'testing' } else { Join-Path $deployments $Edition }
$profile = Join-Path $root 'deployment.toml'
$artifactDirectory = Join-Path $root 'artifacts'
$artifact = Join-Path $artifactDirectory "asec-$Environment.apk"
$state = Join-Path $root 'run-state.json'

function Invoke-Native([string]$File, [string[]]$Arguments) {
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Native command failed ($LASTEXITCODE): $([IO.Path]::GetFileName($File))" }
}

function Invoke-Backend([string[]]$Arguments) {
    Invoke-Native $python (@('-m','backend','--profile',$profile) + $Arguments)
}

function Get-Selection([string]$File) {
    $inspect = @'
import json, sys, tomllib
from pathlib import Path
p = Path(sys.argv[1]).resolve(strict=True)
d = tomllib.loads(p.read_text(encoding="utf-8"))
f = d["festival"]
print(json.dumps(dict(environment=f["environment"], edition=f["id"],
    database=str((p.parent / d.get("database", {}).get("path", "")).resolve()),
    logs=str((p.parent / d.get("logging", {}).get("directory", "logs")).resolve()),
    port=d.get("backend", {}).get("port", 8765))))
'@
    $info = Invoke-Native $python @('-c',$inspect,$File) | ConvertFrom-Json
    if ($info.environment -ne $Environment -or
        ($Environment -ne 'testing' -and $info.edition -cne (Split-Path (Split-Path $File) -Leaf))) {
        throw 'Profile identity does not match the selected environment and edition.'
    }
    $info
}

function Export-Android {
    $kind = if ($CompileOnly) { 'staging-compile-only' } else { $Environment }
    $dest = Join-Path $root ('android-' + $kind + '-' + [Guid]::NewGuid().ToString('N') + '.json')
    $arguments = @('android-config','--to',$dest)
    if ($CompileOnly) { $arguments += '--compile-only' }
    Invoke-Backend $arguments | Write-Host
    if (!(Test-Path -LiteralPath $dest -PathType Leaf)) { throw 'Android export output is missing.' }
    $dest
}

function Confirm-Apk([string]$Path) {
    $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }
    if (!$sdk) { throw 'Set ANDROID_HOME or ANDROID_SDK_ROOT before verifying APKs.' }
    $tools = Get-ChildItem -LiteralPath (Join-Path $sdk 'build-tools') -Directory |
        Where-Object {
            (Test-Path -LiteralPath (Join-Path $_.FullName 'aapt2.exe')) -and
            (Test-Path -LiteralPath (Join-Path $_.FullName 'apksigner.bat'))
        } | Sort-Object { [version]($_.Name -replace '-.*','') } -Descending |
        Select-Object -First 1 -ExpandProperty FullName
    if (!$tools) { throw 'Android SDK build-tools with aapt2 and apksigner were not found.' }
    $expected = @{testing='com.asec.app.debug'; staging='com.asec.app.staging'; production='com.asec.app'}[$Environment]
    $lines = Invoke-Native (Join-Path $tools 'aapt2.exe') @('dump','badging',$Path)
    if (!($lines | Select-String -SimpleMatch "package: name='$expected'")) {
        throw 'APK package does not match the selected environment.'
    }
    Invoke-Native (Join-Path $tools 'apksigner.bat') @('verify',$Path)
}

function Invoke-AndroidBuild {
    $flavor = @{testing='synthetic'; staging='staging'; production='production'}[$Environment]
    $type = if ($Environment -eq 'testing') { 'debug' } else { 'release' }
    $task = 'assemble' + $flavor.Substring(0,1).ToUpperInvariant() + $flavor.Substring(1) +
        $type.Substring(0,1).ToUpperInvariant() + $type.Substring(1)
    $previous = $env:ASEC_ANDROID_CONFIG
    $alias = $null
    $mutex = [Threading.Mutex]::new($false,'Local\ASEC-Android-Build')
    $ownsMutex = $false
    try {
        try { $ownsMutex = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
        if (!$ownsMutex) { throw 'Another ASEC Android build is running.' }
        $env:ASEC_ANDROID_CONFIG = Export-Android
        $base = $repo
        if ($ShortPath) {
            $letter = @('R','S','T','U','V','W','X') | Where-Object {
                !(Get-PSDrive -Name $_ -ErrorAction SilentlyContinue)
            } | Select-Object -First 1
            if (!$letter) { throw 'No unused short drive alias is available.' }
            $candidate = $letter + ':'
            Invoke-Native 'subst.exe' @($candidate,$repo)
            $alias = $candidate
            $base = $alias + '\'
        }
        $arguments = @('--no-daemon','--console=plain','--max-workers=2',$task)
        if ($Offline) { $arguments += '--offline' }
        if ($CompileOnly) { $arguments += '-PasecCompileOnly=true' }
        if ($Abi) { $arguments += "-PreactNativeArchitectures=$Abi" }
        $android = Join-Path $base 'app\android'
        Push-Location -LiteralPath $android
        try { Invoke-Native (Join-Path $android 'gradlew.bat') $arguments }
        finally { Pop-Location }
        $source = Join-Path $repo "app\android\app\build\outputs\apk\$flavor\$type\app-$flavor-$type.apk"
        if (!(Test-Path -LiteralPath $source -PathType Leaf)) { throw 'Expected APK output is missing.' }
        Confirm-Apk $source
        $null = New-Item -ItemType Directory -Force -Path $artifactDirectory
        $destination = if ($CompileOnly) { Join-Path $artifactDirectory 'asec-staging-compile-only.apk' } else { $artifact }
        Copy-Item -LiteralPath $source -Destination $destination
        Get-FileHash -LiteralPath $destination -Algorithm SHA256
    }
    finally {
        try {
            $env:ASEC_ANDROID_CONFIG = $previous
            if ($alias) { Invoke-Native 'subst.exe' @($alias,'/d') }
        }
        finally {
            if ($ownsMutex) { $mutex.ReleaseMutex() }
            $mutex.Dispose()
        }
    }
}

function Stop-ManagedProcesses([string]$StateFile) {
    if (!(Test-Path -LiteralPath $StateFile -PathType Leaf)) { return }
    foreach ($record in (Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json)) {
        $process = Get-Process -Id $record.Id -ErrorAction SilentlyContinue
        if ($process -and $process.ProcessName -eq 'python' -and
            $process.StartTime.ToUniversalTime().Ticks.ToString() -eq $record.Started) {
            $killOutput = & taskkill.exe /PID ([string]$record.Id) /T /F 2>&1
            $killExit = $LASTEXITCODE
            if (!$process.WaitForExit(5000)) {
                $killOutput | Write-Host
                throw "ASEC process $($record.Id) is still running (taskkill exit $killExit)."
            }
        }
    }
    Remove-Item -LiteralPath $StateFile
}

function Start-ManagedProcesses($Info, [string]$StateFile) {
    if (Test-Path -LiteralPath $StateFile -PathType Leaf) { throw 'Use Stop before starting this edition again.' }
    Invoke-Backend @('doctor')
    $null = New-Item -ItemType Directory -Force -Path $Info.logs
    $stamp = [Guid]::NewGuid().ToString('N')
    $records = @()
    try {
        foreach ($kind in @('serve-api','deliver')) {
            $startParams = @{
                FilePath=$python; WorkingDirectory=$repo; WindowStyle='Hidden'; PassThru=$true
                ArgumentList=@('-m','backend','--profile',('"' + $profile + '"'),$kind)
                RedirectStandardOutput=(Join-Path $Info.logs "$kind-$stamp.out.log")
                RedirectStandardError=(Join-Path $Info.logs "$kind-$stamp.err.log")
            }
            $process = Start-Process @startParams
            $records += @{ Id=$process.Id; Started=$process.StartTime.ToUniversalTime().Ticks.ToString() }
            ConvertTo-Json -InputObject $records | Set-Content -LiteralPath $StateFile -Encoding UTF8
        }
        for ($attempt = 0; $attempt -lt 20; $attempt++) {
            if (@($records | Where-Object { !(Get-Process -Id $_.Id -ErrorAction SilentlyContinue) }).Count) {
                throw 'An ASEC process exited during startup. Check the edition logs.'
            }
            try {
                $null = Invoke-RestMethod -Uri "http://127.0.0.1:$($Info.port)/readyz" -TimeoutSec 2
                return
            } catch { Start-Sleep -Milliseconds 500 }
        }
        throw 'ASEC readiness endpoint failed. Check the edition logs.'
    } catch {
        Stop-ManagedProcesses $StateFile
        throw
    }
}

Push-Location -LiteralPath $repo
$serviceMutex = $null
$ownsServiceMutex = $false
try {
    if ($Action -in @('Start','Stop','Switch')) {
        $serviceMutex = [Threading.Mutex]::new($false,'Local\ASEC-Service-Control')
        try { $ownsServiceMutex = $serviceMutex.WaitOne(0) }
        catch [Threading.AbandonedMutexException] { $ownsServiceMutex = $true }
        if (!$ownsServiceMutex) { throw 'Another ASEC service command is running.' }
    }
    $adb = if ($env:ANDROID_HOME) { Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe' } else { 'adb.exe' }
    $adbArgs = if ($Serial) { @('-s',$Serial) } else { @() }
    if ($Action -eq 'Initialize' -and !(Test-Path -LiteralPath $profile -PathType Leaf)) {
        if ($Environment -eq 'testing') {
            Invoke-Native $python @('-m','backend','test-setup','--root',$root)
        } else {
            $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
            $null = New-Item -ItemType Directory -Force -Path $root
            if ((Get-Item -LiteralPath $root).Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw 'Deployment directory must not be a link.'
            }
            Invoke-Native 'icacls.exe' @($root,'/inheritance:r','/grant:r',("*" + $sid + ':(OI)(CI)F'),'*S-1-5-18:(OI)(CI)F')
            Invoke-Native $python @('-m','backend','deployment-init','--root',$LocalRoot,'--id',$Edition,'--environment',$Environment)
        }
        return
    }

    $info = Get-Selection $profile
    $optionalDryRun = if ($DryRun) { @('--dry-run') } else { @() }
    switch ($Action) {
        'Health'          { Invoke-Backend @('doctor') }
        'Validate'        { Invoke-Backend @('doctor') }
        'Initialize'      { Invoke-Backend @('db-init') }
        'DatabaseStatus'  { Invoke-Backend @('db-status') }
        'Backup'          { Invoke-Backend (@('backup') + $optionalDryRun) }
        'Migrate'         { Invoke-Backend (@('migrate') + $optionalDryRun) }
        'Reset' {
            if ($ConfirmEdition -cne $info.edition) { throw "Reset requires -ConfirmEdition $($info.edition)." }
            Invoke-Backend @('db-reset','--confirm',$ConfirmEdition)
        }
        'Recover' {
            if (!$BackupFile -or !$RestoreTo) { throw 'Recovery requires -BackupFile and -RestoreTo.' }
            Invoke-Backend @('db-import','--from',[IO.Path]::GetFullPath($BackupFile),'--to',$RestoreTo)
        }
        'RosterCheck' {
            if (!$Roster) { throw 'Roster validation requires -Roster.' }
            Invoke-Backend @('db-status')
            Invoke-Backend @('roster-check',[IO.Path]::GetFullPath($Roster),'--db',$info.database)
        }
        'RosterImport' {
            if (!$Roster -or $Environment -eq 'testing') { throw 'Roster import requires staging or production and -Roster.' }
            Invoke-Backend @('db-status')
            if ($Verticals) {
                $verticalFile = [IO.Path]::GetFullPath($Verticals)
                Invoke-Backend @('vertical-load',$verticalFile,'--db',$info.database)
                Invoke-Backend @('vertical-load',$verticalFile,'--db',$info.database,'--commit')
            }
            $rosterFile = [IO.Path]::GetFullPath($Roster)
            Invoke-Backend @('roster-check',$rosterFile,'--db',$info.database)
            Invoke-Backend @('roster-load',$rosterFile,'--db',$info.database,'--commit')
        }
        'Start' {
            if ($AdbReverse) { Invoke-Native $adb ($adbArgs + @('get-state')) }
            Start-ManagedProcesses $info $state
            if ($AdbReverse) {
                try {
                    Invoke-Native $adb ($adbArgs + @('reverse','tcp:8765','tcp:8765'))
                    Invoke-Native $adb ($adbArgs + @('reverse','tcp:8081','tcp:8081'))
                } catch {
                    Stop-ManagedProcesses $state
                    throw
                }
            }
        }
        'Stop' {
            Stop-ManagedProcesses $state
            if ($AdbReverse) {
                Invoke-Native $adb ($adbArgs + @('reverse','--remove','tcp:8765'))
                Invoke-Native $adb ($adbArgs + @('reverse','--remove','tcp:8081'))
            }
        }
        'Switch' {
            Invoke-Backend @('doctor')
            $previousRoot = Join-Path $deployments $FromEdition
            $null = Get-Selection (Join-Path $previousRoot 'deployment.toml')
            Stop-ManagedProcesses (Join-Path $previousRoot 'run-state.json')
            Start-ManagedProcesses $info $state
        }
        'ExportAndroid' { Export-Android }
        'Build'         { Invoke-AndroidBuild }
        'Install' {
            if (!(Test-Path -LiteralPath $artifact -PathType Leaf)) { throw 'Build the selected environment APK before installing.' }
            Confirm-Apk $artifact
            Invoke-Native $adb ($adbArgs + @('install','-r',$artifact))
        }
        'Metro' {
            $previous = $env:ASEC_ANDROID_CONFIG
            try {
                $env:ASEC_ANDROID_CONFIG = Export-Android
                Invoke-Native 'npm.cmd' @('--prefix','app','start','--','--host','127.0.0.1')
            } finally { $env:ASEC_ANDROID_CONFIG = $previous }
        }
    }
}
finally {
    if ($ownsServiceMutex) { $serviceMutex.ReleaseMutex() }
    if ($serviceMutex) { $serviceMutex.Dispose() }
    Pop-Location
}
