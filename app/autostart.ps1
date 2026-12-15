param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('Enable', 'Disable')]
  [string]$Mode,
  [string]$StartupFolder = [Environment]::GetFolderPath('Startup')
)
$ErrorActionPreference = 'Stop'
$launcher = Join-Path (Split-Path -Parent $PSScriptRoot) '01 Start.cmd'
$link = Join-Path $StartupFolder 'Desktop Companion 3D.lnk'
if ($Mode -eq 'Disable') {
  if (Test-Path -LiteralPath $link -PathType Leaf) {
    $existing = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
    if ([System.IO.Path]::GetFileName($existing.TargetPath) -ne '01 Start.cmd' -or
        $existing.Description -ne 'Desktop Companion 3D source launcher') {
      throw 'A different shortcut uses this name. It was left alone.'
    }
    Remove-Item -LiteralPath $link
  }
  Write-Host 'Desktop Companion 3D autostart is disabled.'
  exit
}
if (-not (Test-Path -LiteralPath $launcher -PathType Leaf)) { throw "Launcher not found: $launcher" }
if (-not (Test-Path -LiteralPath $StartupFolder -PathType Container)) { throw 'Windows startup folder is unavailable.' }
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
if ((Test-Path -LiteralPath $link) -and $shortcut.Description -ne 'Desktop Companion 3D source launcher') {
  throw 'A different shortcut uses this name. It was left alone.'
}
$shortcut.TargetPath = $launcher
$shortcut.WorkingDirectory = Split-Path -Parent $launcher
$shortcut.Description = 'Desktop Companion 3D source launcher'
$shortcut.WindowStyle = 7
$shortcut.Save()
Write-Host 'Desktop Companion 3D will start at the next Windows sign-in.'
