# Optional post-install smoke test. No downloads, registry changes or account access.
[CmdletBinding()]
param(
    [string]$Executable = (Join-Path $env:LOCALAPPDATA 'Programs\Research Routes\Research Routes.exe')
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Executable -PathType Leaf)) {
    throw 'Research Routes is not installed at the supplied path.'
}
$metadata = (Get-Item -LiteralPath $Executable).VersionInfo
if ($metadata.ProductName -ne 'Research Routes') { throw 'Unexpected application identity.' }
$loader = Join-Path (Split-Path -Parent $Executable) 'WebView2Loader.dll'
if (-not (Test-Path -LiteralPath $loader -PathType Leaf)) { throw 'The WebView2 loader is missing.' }
Write-Output ("Research Routes " + $metadata.ProductVersion)
$trial = Start-Process -FilePath $Executable -ArgumentList '--self-check' -PassThru
if (-not $trial.WaitForExit(60000)) {
    if (-not $trial.HasExited) { $trial.Kill() }
    throw 'The isolated smoke test timed out.'
}
if ($trial.ExitCode -ne 0) { throw ("Self-check failed with exit code " + $trial.ExitCode) }
Write-Output 'The isolated desktop self-check passed.'
