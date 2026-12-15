$ErrorActionPreference='Stop'
$framework=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319'
$csc=Join-Path $framework 'csc.exe'
$metadata=Join-Path $env:SystemRoot 'System32\WinMetadata'
Push-Location -LiteralPath $PSScriptRoot
try {
  & $csc /nologo /optimize+ /target:exe /out:Peak.exe Peak.cs
  if($LASTEXITCODE -ne 0){throw 'Peak compilation failed'}
  & $csc /nologo /optimize+ /target:exe /out:Song.exe "/r:$framework\System.Runtime.dll" "/r:$framework\System.Runtime.WindowsRuntime.dll" "/r:$metadata\Windows.Media.winmd" "/r:$metadata\Windows.Foundation.winmd" Song.cs
  if($LASTEXITCODE -ne 0){throw 'Song compilation failed'}
} finally { Pop-Location }

