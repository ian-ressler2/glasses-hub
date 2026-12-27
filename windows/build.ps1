# Builds GlassesHub.exe with the C# compiler that is already part of Windows.
# The only download is Microsoft's WebView2 SDK package from nuget.org.
param([string]$Out = (Join-Path $env:USERPROFILE 'GlassesHub'))
$ErrorActionPreference = 'Stop'
$version = '1.0.4443.33'
$work = Join-Path $env:TEMP "glasseshub-build-$version"
New-Item -ItemType Directory -Force $work, $Out | Out-Null

$zip = Join-Path $work 'webview2.zip'
if (-not (Test-Path $zip)) {
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $zip -UseBasicParsing
}
$sdk = Join-Path $work 'sdk'
if (-not (Test-Path $sdk)) { Expand-Archive $zip $sdk }

foreach ($file in 'lib\net462\Microsoft.Web.WebView2.Core.dll', 'lib\net462\Microsoft.Web.WebView2.WinForms.dll', 'runtimes\win-x64\native\WebView2Loader.dll') {
    Copy-Item (Join-Path $sdk $file) $Out -Force
}

# Wrap the PNG icon as an .ico file.
$png = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot '..\icons\icon-192.png'))
$ico = New-Object IO.MemoryStream
$w = New-Object IO.BinaryWriter $ico
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]1)
$w.Write([byte]192); $w.Write([byte]192); $w.Write([byte]0); $w.Write([byte]0)
$w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$png.Length); $w.Write([uint32]22)
$w.Write($png); $w.Flush()
$icoPath = Join-Path $work 'app.ico'
[IO.File]::WriteAllBytes($icoPath, $ico.ToArray())

$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /platform:x64 /optimize+ "/out:$Out\GlassesHub.exe" "/win32icon:$icoPath" "/win32manifest:$PSScriptRoot\app.manifest" "/resource:$PSScriptRoot\bar.html,bar.html" "/resource:$PSScriptRoot\numbers.js,numbers.js" "/resource:$PSScriptRoot\fullscreen.js,fullscreen.js" "/resource:$PSScriptRoot\video.js,video.js" "/resource:$PSScriptRoot\help.js,help.js" /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\WPF\System.Speech.dll" "/r:$Out\Microsoft.Web.WebView2.Core.dll" "/r:$Out\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\GlassesHub.cs" "$PSScriptRoot\Voice.cs" "$PSScriptRoot\Actions.cs"
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
Write-Host "Built $Out\GlassesHub.exe"
