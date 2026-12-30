[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('testing','production')][string]$Environment,
    [Parameter(Mandatory)][ValidateSet(
        'Health','Validate','Initialize','Start','Stop','Reset','ExportAndroid','Build','BuildWeb',
        'DatabaseStatus','Backup','Migrate','Recover','RosterCheck','RosterImport','Switch'
    )][string]$Action,
    [string]$LocalRoot = 'D:\ASEC-Local',
    [string]$Edition,
    [string]$ConfirmEdition,
    [string]$Roster,
    [string]$Verticals,
    [string]$BackupFile,
    [string]$RestoreTo,
    [switch]$Offline,
    [switch]$ShortPath,
    [switch]$DryRun,
    [switch]$AllowProduction
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$Environment = $Environment.ToLowerInvariant()
if ($Action -eq 'Reset' -and $Environment -ne 'testing') { throw 'Only Testing can be reset.' }
if ($DryRun -and $Action -notin @('Backup','Migrate')) {
    throw 'Dry-run mode is available only for backup or migration.'
}
if ($Environment -eq 'production' -and !$AllowProduction -and
    !($Action -eq 'Migrate' -and $DryRun) -and
    $Action -in @('Initialize','Start','Migrate','Recover','RosterImport','Switch')) {
    throw 'This production operation requires -AllowProduction.'
}
if (!$Edition) { $Edition = @{testing='testing'; production='fest2027'}[$Environment] }
if ($Edition -cnotmatch '^[a-z0-9][a-z0-9._-]{0,63}$' -or
    ($Environment -eq 'testing' -and $Edition -ne 'testing') -or
    ($Environment -eq 'production' -and $Edition -eq 'testing')) {
    throw 'Invalid deployment edition.'
}
if ($Action -eq 'Switch' -and $Environment -ne 'production') {
    throw 'Select Production to transition from Testing.'
}

$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$python = Join-Path $repo '.venv\Scripts\python.exe'
$LocalRoot = [IO.Path]::GetFullPath($LocalRoot)
$deployments = Join-Path $LocalRoot 'deployments'
$root = Join-Path $deployments $Edition
$profile = Join-Path $root 'deployment.toml'
$artifactDirectory = Join-Path $LocalRoot 'artifacts'
$artifact = Join-Path $artifactDirectory 'asec-release.apk'
$state = Join-Path $root 'run-state.json'

function Invoke-Native([string]$File, [string[]]$Arguments) {
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Native command failed ($LASTEXITCODE): $([IO.Path]::GetFileName($File))" }
}

function Invoke-Backend([string[]]$Arguments) {
    Invoke-Native $python (@('-m','backend','--profile',$profile) + $Arguments)
}

function Get-Selection([string]$File, [string]$Mode = $Environment) {
    $inspect = @'
import json, sys
from backend.deployment import _load_toml, shared_provider_path
from pathlib import Path
p = Path(sys.argv[1]).resolve(strict=True)
d = _load_toml(p)
shared = shared_provider_path(d, p.parent)
if shared != Path(sys.argv[2]).resolve():
    sys.exit("The mode must use the shared configuration under LocalRoot.")
providers = _load_toml(shared)
backend = providers.get("backend", {})
mode_web_dist = d.get("web", {}).get("dist")
web_dist = mode_web_dist or providers.get("web", {}).get("dist")
f = d["festival"]
print(json.dumps(dict(environment=f["environment"], edition=f["id"],
    database=str((p.parent / d.get("database", {}).get("path", "")).resolve()),
    logs=str((p.parent / d.get("logging", {}).get("directory", "logs")).resolve()),
    port=backend.get("port", 8765), host=backend.get("host", "127.0.0.1"),
    guild=d.get("discord", {}).get("guild_id"), url=backend.get("public_url"),
    web_dist=str(((p.parent if mode_web_dist else shared.parent) / web_dist).resolve())
    if web_dist else None)))
'@
    $shared = Join-Path $LocalRoot 'shared\providers.toml'
    $info = Invoke-Native $python @('-c',$inspect,$File,$shared) | ConvertFrom-Json
    if ($info.environment -ne $Mode -or
        $info.edition -cne (Split-Path (Split-Path $File) -Leaf)) {
        throw 'Profile identity does not match the selected environment and edition.'
    }
    $info
}

function Export-Android {
    $dest = Join-Path $root ('android-release-' + [Guid]::NewGuid().ToString('N') + '.json')
    Invoke-Backend @('android-config','--to',$dest) | Write-Host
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
    $lines = Invoke-Native (Join-Path $tools 'aapt2.exe') @('dump','badging',$Path)
    $versionSource = Join-Path $repo 'app\android\release-version.properties'
    $versionCode = (Select-String -LiteralPath $versionSource -Pattern '^versionCode=(\d+)$').Matches[0].Groups[1].Value
    if (!($lines | Select-String -SimpleMatch "package: name='com.asec.app' versionCode='$versionCode'") -or
        ($lines | Select-String 'application-debuggable|android.permission.CALL_PHONE')) {
        throw 'APK package, version or security flags are wrong.'
    }
    $cert = Invoke-Native (Join-Path $tools 'apksigner.bat') @('verify','--print-certs',$Path)
    if (!($cert | Select-String -SimpleMatch 'certificate SHA-256 digest: 0074350d5c8a003d71a22df7dd9df52cdd916fe514cc3ce79c92d34b703cd03f')) {
        throw 'APK signature does not match the production certificate.'
    }
    $manifest = Invoke-Native (Join-Path $tools 'aapt2.exe') @('dump','xmltree',$Path,'--file','AndroidManifest.xml')
    if (!($manifest | Select-String 'usesCleartextTraffic.*(false|0x0\s*$)')) {
        throw 'The release APK must explicitly disallow cleartext.'
    }
    $verify = @'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as apk:
    if apk.getinfo("assets/index.android.bundle").file_size == 0:
        sys.exit("The release APK is missing its JavaScript bundle.")
    if any(name.lower().endswith((".env", ".p12", ".jks", "service-account.json")) for name in apk.namelist()):
        sys.exit("Release APK contains a protected configuration file.")
'@
    Invoke-Native $python @('-c',$verify,$Path)
    $lines | Select-String -SimpleMatch "package: name='com.asec.app'" | Write-Host
    $cert | Select-String -SimpleMatch 'certificate SHA-256 digest:' | Write-Host
}

function Invoke-AndroidBuild {
    $task = 'assembleProductionRelease'
    $previous = $env:ASEC_ANDROID_CONFIG
    $alias = $null
    $export = $null
    $mutex = [Threading.Mutex]::new($false,'Local\ASEC-Android-Build')
    $ownsMutex = $false
    try {
        try { $ownsMutex = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
        if (!$ownsMutex) { throw 'Another ASEC Android build is running.' }
        $export = Export-Android
        $env:ASEC_ANDROID_CONFIG = $export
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
        $android = Join-Path $base 'app\android'
        Push-Location -LiteralPath $android
        try { Invoke-Native (Join-Path $android 'gradlew.bat') $arguments }
        finally { Pop-Location }
        $source = Join-Path $repo 'app\android\app\build\outputs\apk\production\release\app-production-release.apk'
        if (!(Test-Path -LiteralPath $source -PathType Leaf)) { throw 'Expected APK output is missing.' }
        Confirm-Apk $source
        $null = New-Item -ItemType Directory -Force -Path $artifactDirectory
        Copy-Item -LiteralPath $source -Destination $artifact
        Get-FileHash -LiteralPath $artifact -Algorithm SHA256
    }
    finally {
        try {
            $env:ASEC_ANDROID_CONFIG = $previous
            if ($export) { Remove-Item -LiteralPath $export }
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
    if ($Info.web_dist -and !(Test-Path -LiteralPath (Join-Path $Info.web_dist 'index.html') -PathType Leaf)) {
        throw 'The web application is enabled. Run BuildWeb before starting services.'
    }
    if (Get-ChildItem -LiteralPath $deployments -Directory |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'run-state.json') -PathType Leaf }) {
        throw 'Stop the running ASEC mode before starting services.'
    }
    if (Test-Path -LiteralPath (Join-Path $LocalRoot 'testing\run-state.json') -PathType Leaf) {
        throw 'Stop the old synthetic developer processes before starting services.'
    }
    if (Get-NetTCPConnection -LocalPort $Info.port -State Listen -ErrorAction SilentlyContinue) {
        throw 'The backend port already has a listener. Stop it before starting ASEC.'
    }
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
                $probeHost = if ($Info.host -in @('0.0.0.0','localhost')) { '127.0.0.1' } elseif (
                    $Info.host -in @('::','::1')
                ) { '[::1]' } else { $Info.host }
                $null = Invoke-RestMethod -Uri "http://${probeHost}:$($Info.port)/readyz" -TimeoutSec 2
                if ($Info.web_dist) {
                    $webResponse = Invoke-WebRequest -Uri "$($Info.url.TrimEnd('/'))/app/manifest.webmanifest" -TimeoutSec 3
                    $manifestBody = $webResponse.Content
                    if ($manifestBody -is [byte[]]) {
                        $manifestBody = [Text.Encoding]::UTF8.GetString($manifestBody)
                    }
                    $manifest = ConvertFrom-Json -InputObject $manifestBody
                    if ($manifest.display -ne 'standalone') { throw 'PWA manifest verification failed.' }
                }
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
    if ($Action -in @('Initialize','Start','Stop','Reset','Switch','Migrate','Recover','RosterImport')) {
        $serviceMutex = [Threading.Mutex]::new($false,'Local\ASEC-Service-Control')
        try { $ownsServiceMutex = $serviceMutex.WaitOne(0) }
        catch [Threading.AbandonedMutexException] { $ownsServiceMutex = $true }
        if (!$ownsServiceMutex) { throw 'Another ASEC service command is running.' }
    }
    if ($Action -eq 'Initialize' -and !(Test-Path -LiteralPath $profile -PathType Leaf)) {
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        foreach ($private in @((Join-Path $LocalRoot 'shared'), $root)) {
            $null = New-Item -ItemType Directory -Force -Path $private
            if ((Get-Item -LiteralPath $private).Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw 'Configuration directories must not be links.'
            }
            Invoke-Native 'icacls.exe' @($private,'/inheritance:r','/grant:r',("*" + $sid + ':(OI)(CI)F'),'*S-1-5-18:(OI)(CI)F')
        }
        Invoke-Native $python @('-m','backend','deployment-init','--root',$LocalRoot,'--id',$Edition,'--environment',$Environment)
        return
    }

    $info = Get-Selection $profile
    $testingRoot = Join-Path $deployments 'testing'
    $testingProfile = Join-Path $testingRoot 'deployment.toml'
    foreach ($other in Get-ChildItem -LiteralPath $deployments -Directory) {
        $otherProfile = Join-Path $other.FullName 'deployment.toml'
        if ($otherProfile -eq $profile -or !(Test-Path -LiteralPath $otherProfile -PathType Leaf)) { continue }
        $compare = @'
import sys
from pathlib import Path
from backend.deployment import _load_toml

path = Path(sys.argv[1]).resolve()
selected = Path(sys.argv[2]).resolve()
profile = _load_toml(path)
other = (path.parent / profile["database"]["path"]).resolve()
if selected == other or (selected.is_file() and other.is_file() and selected.samefile(other)):
    sys.exit("Deployment database paths must be distinct.")
other_mode = profile["festival"]["environment"]
other_guild = profile.get("discord", {}).get("guild_id")
if other_mode in {"testing", "production"} and other_mode != sys.argv[3]:
    if other_guild and other_guild == sys.argv[4]:
        sys.exit("Testing and Production must use different Discord guilds.")
'@
        $selectedGuild = if ($info.guild) { [string]$info.guild } else { '-' }
        Invoke-Native $python @('-c',$compare,$otherProfile,$info.database,$Environment,$selectedGuild)
    }
    $optionalDryRun = if ($DryRun) { @('--dry-run') } else { @() }
    switch ($Action) {
        'Health' {
            Invoke-Backend @('doctor')
            $null = Invoke-RestMethod -Uri ($info.url.TrimEnd('/') + '/readyz') -TimeoutSec 10
            Write-Host 'Public HTTPS readiness passed.'
        }
        'Validate'        { Invoke-Backend @('doctor','--config-only') }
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
            if (!$Roster) { throw 'Roster import requires -Roster.' }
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
        'Start' { Start-ManagedProcesses $info $state }
        'Stop'  { Stop-ManagedProcesses $state }
        'Switch' {
            Invoke-Backend @('doctor')
            $null = Get-Selection $testingProfile 'testing'
            Stop-ManagedProcesses (Join-Path $testingRoot 'run-state.json')
            Invoke-Native $python @('-m','backend','--profile',$testingProfile,'backup')
            Start-ManagedProcesses $info $state
        }
        'ExportAndroid' { Export-Android }
        'Build'         { Invoke-AndroidBuild }
        'BuildWeb' {
            $previousDist = $env:ASEC_WEB_DIST
            try {
                $env:ASEC_WEB_DIST = if ($info.web_dist) { $info.web_dist } else { Join-Path $artifactDirectory 'web' }
                $npm = (Get-Command npm.cmd -ErrorAction Stop).Source
                $sharedPackage = Join-Path $repo 'app\node_modules\@react-navigation\native\package.json'
                if (!(Test-Path -LiteralPath $sharedPackage -PathType Leaf)) {
                    Invoke-Native $npm @('--prefix', (Join-Path $repo 'app'), 'ci')
                }
                if (!$env:ASEC_WEB_TOOLCHAIN) {
                    Invoke-Native $npm @('--prefix', (Join-Path $repo 'app\web'), 'ci', '--legacy-peer-deps')
                }
                Invoke-Native $npm @('--prefix', (Join-Path $repo 'app\web'), 'run', 'build')
                foreach ($file in @('index.html','manifest.webmanifest','sw.js')) {
                    if (!(Test-Path -LiteralPath (Join-Path $env:ASEC_WEB_DIST $file) -PathType Leaf)) {
                        throw 'The web build did not produce all required files.'
                    }
                }
                Write-Output "Web application build: $env:ASEC_WEB_DIST"
            } finally { $env:ASEC_WEB_DIST = $previousDist }
        }

    }
}
finally {
    if ($ownsServiceMutex) { $serviceMutex.ReleaseMutex() }
    if ($serviceMutex) { $serviceMutex.Dispose() }
    Pop-Location
}
