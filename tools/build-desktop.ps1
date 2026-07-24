param(
  [ValidateSet("windows", "macos", "all")]
  [string]$Platform = "windows",
  [switch]$Release,
  [switch]$RemoteMac,
  [string]$Ref = "main"
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$ShellDir = Join-Path $Root "apps\nova-shell"
$Brand = Get-Content (Join-Path $ShellDir "src\brand\nova-brand.json") -Raw | ConvertFrom-Json
$NovaExecutableName = if ($Brand.executable_name) { [string]$Brand.executable_name } else { [string]$Brand.app_id }
$Profile = if ($Release) { "release" } else { "debug" }
$ArtifactsRoot = Join-Path $Root "dist-desktop"

function Invoke-Checked {
  param([string]$Command, [string[]]$CommandArgs, [string]$WorkingDirectory = $Root)
  Push-Location $WorkingDirectory
  try {
    & $Command @CommandArgs
    if ($LASTEXITCODE -ne 0) {
      throw "$Command exited with $LASTEXITCODE"
    }
  } finally {
    Pop-Location
  }
}

function Assert-ArtifactPath {
  param([string]$Path)
  $FullPath = [System.IO.Path]::GetFullPath($Path)
  $FullRoot = [System.IO.Path]::GetFullPath($ArtifactsRoot)
  if (!$FullPath.StartsWith($FullRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to modify path outside dist-desktop: $FullPath"
  }
}

function Copy-ShellAssets {
  param([string]$TargetDirectory)
  $ShellTarget = Join-Path $TargetDirectory "shell"
  Assert-ArtifactPath -Path $ShellTarget
  if (Test-Path $ShellTarget) {
    Remove-Item -LiteralPath $ShellTarget -Recurse -Force
  }
  New-Item -ItemType Directory -Force -Path $ShellTarget | Out-Null
  Copy-Item -Path (Join-Path $ShellDir "dist\*") -Destination $ShellTarget -Recurse -Force
  return $ShellTarget
}

function Write-DesktopManifest {
  param(
    [string]$PlatformName,
    [string]$TargetDirectory,
    [string]$Strategy,
    [string]$BinaryPath = "",
    [string]$ShellAssetsPath = "",
    [string]$Workflow = "",
    [string]$Reason = ""
  )
  New-Item -ItemType Directory -Force -Path $TargetDirectory | Out-Null
  $Manifest = [ordered]@{
    schema_version = 1
    generated_at = (Get-Date).ToUniversalTime().ToString("o")
    platform = $PlatformName
    profile = $Profile
    strategy = $Strategy
    binary = $BinaryPath
    shell_assets = $ShellAssetsPath
    workflow = $Workflow
    ref = $Ref
    reason = $Reason
  }
  $ManifestPath = Join-Path $TargetDirectory "build-manifest.json"
  $Manifest | ConvertTo-Json -Depth 6 | Set-Content -Path $ManifestPath -Encoding UTF8
  return $ManifestPath
}

function Build-Windows {
  Write-Host "Building Nova shell bundle"
  Invoke-Checked -Command "npm" -CommandArgs @("run", "build") -WorkingDirectory $ShellDir

  Write-Host "Building turing-nova host for Windows ($Profile)"
  $CargoTargetDir = Join-Path $ArtifactsRoot "cargo-target\windows"
  Assert-ArtifactPath -Path $CargoTargetDir
  New-Item -ItemType Directory -Force -Path $CargoTargetDir | Out-Null
  $cargoArgs = @("build", "--locked", "-p", "turing-nova")
  if ($Release) { $cargoArgs += "--release" }
  $PreviousCargoTargetDir = $env:CARGO_TARGET_DIR
  try {
    $env:CARGO_TARGET_DIR = $CargoTargetDir
    Invoke-Checked -Command "cargo" -CommandArgs $cargoArgs -WorkingDirectory $Root
  } finally {
    $env:CARGO_TARGET_DIR = $PreviousCargoTargetDir
  }

  $Binary = Join-Path $CargoTargetDir ("{0}\turing-nova.exe" -f $Profile)
  if (!(Test-Path $Binary)) {
    throw "Expected Windows binary was not produced: $Binary"
  }

  $TargetDir = Join-Path $ArtifactsRoot ("windows\{0}" -f $Profile)
  Assert-ArtifactPath -Path $TargetDir
  if (Test-Path $TargetDir) {
    Remove-Item -LiteralPath $TargetDir -Recurse -Force
  }
  New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
  $PackagedBinary = Join-Path $TargetDir ("{0}.exe" -f $NovaExecutableName)
  Copy-Item -Path $Binary -Destination $PackagedBinary -Force
  $ShellAssets = Copy-ShellAssets -TargetDirectory $TargetDir
  $Manifest = Write-DesktopManifest -PlatformName "windows" -TargetDirectory $TargetDir -Strategy "local" -BinaryPath $PackagedBinary -ShellAssetsPath $ShellAssets

  Write-Host "Windows desktop build ready: $Binary"
  Write-Host "Windows desktop package ready: $TargetDir"
  Write-Host "Windows desktop manifest ready: $Manifest"
}

function Invoke-GhQuiet {
  param([string[]]$CommandArgs)
  Push-Location $Root
  $PreviousErrorActionPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    & gh @CommandArgs *> $null
    $ExitCode = $LASTEXITCODE
    return $ExitCode -eq 0
  } finally {
    $ErrorActionPreference = $PreviousErrorActionPreference
    Pop-Location
  }
}

function Assert-RemoteMacWorkflowReady {
  Invoke-Checked -Command "gh" -CommandArgs @("auth", "status") -WorkingDirectory $Root
  $workflowAvailable = Invoke-GhQuiet -CommandArgs @("workflow", "view", "desktop-host-build.yml", "--ref", $Ref, "--yaml")
  if (!$workflowAvailable) {
    throw "desktop-host-build.yml is not available on GitHub ref '$Ref'. Commit and push .github/workflows/desktop-host-build.yml to that ref before rerunning with -RemoteMac."
  }
}

function Request-MacBuild {
  $gh = Get-Command gh -ErrorAction SilentlyContinue
  if (!$gh) {
    throw "GitHub CLI is required for remote macOS builds from Windows. Install gh, authenticate, then rerun with -RemoteMac."
  }
  Assert-RemoteMacWorkflowReady
  Write-Host "Triggering remote macOS build workflow on $Ref"
  Invoke-Checked -Command "gh" -CommandArgs @("workflow", "run", "desktop-host-build.yml", "--ref", $Ref, "-f", "platform=macos") -WorkingDirectory $Root
  $TargetDir = Join-Path $ArtifactsRoot ("macos\{0}" -f $Profile)
  $Manifest = Write-DesktopManifest -PlatformName "macos" -TargetDirectory $TargetDir -Strategy "github-actions-macos-runner" -Workflow "desktop-host-build.yml" -Reason "Remote macOS build requested through GitHub Actions."
  Write-Host "macOS remote build request manifest ready: $Manifest"
}

function Write-MacRemoteRequired {
  $TargetDir = Join-Path $ArtifactsRoot ("macos\{0}" -f $Profile)
  $Manifest = Write-DesktopManifest -PlatformName "macos" -TargetDirectory $TargetDir -Strategy "github-actions-macos-runner" -Workflow "desktop-host-build.yml" -Reason "macOS native artifacts require a macOS runner. Rerun with -RemoteMac."
  Write-Host "macOS remote build requirement recorded: $Manifest"
}

if ($Platform -eq "windows" -or $Platform -eq "all") {
  Build-Windows
}

if ($Platform -eq "macos" -or $Platform -eq "all") {
  if (!$RemoteMac) {
    Write-Host "macOS native artifacts require a macOS runner. Rerun with -RemoteMac to trigger GitHub Actions."
    Write-MacRemoteRequired
  } else {
    Request-MacBuild
  }
}
