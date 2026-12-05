param(
  [Parameter(Mandatory=$true)][string]$Dir,
  [Parameter(Mandatory=$true)][string]$Out,
  [string]$Langs = "es-ES,zh-Hans-CN",
  [string]$Filter = "*.jpg"
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq "AsTask" -and
  $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation``1"
})[0]

function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $null = $netTask.Wait(-1)
  $netTask.Result
}

$engines = @{}
foreach ($tag in $Langs.Split(",")) {
  $language = New-Object Windows.Globalization.Language($tag.Trim())
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
  if ($null -eq $engine) { throw "OCR engine unavailable for $tag" }
  $engines[$tag.Trim()] = $engine
}

$files = Get-ChildItem -Path $Dir -Filter $Filter | Sort-Object Name
$sb = New-Object System.Text.StringBuilder

foreach ($f in $files) {
  $name = $f.BaseName
  if ($name -match '^p(\d+)$') { $idx = [int]$Matches[1] } else { $idx = -1 }

  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f.FullName)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

  foreach ($tag in $engines.Keys) {
    $result = Await ($engines[$tag].RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    foreach ($line in $result.Lines) {
      foreach ($w in $line.Words) {
        $t = $w.Text -replace "`t", " " -replace "`r", " " -replace "`n", " "
        $r = $w.BoundingRect
        $null = $sb.AppendLine("$idx`t$tag`t$t`t$([int]$r.X)`t$([int]$r.Y)`t$([int]$r.Width)`t$([int]$r.Height)")
      }
    }
  }
  $stream.Dispose()
  Write-Progress -Activity "OCR" -Status $name -PercentComplete (($files.IndexOf($f)+1) * 100 / $files.Count)
}

[System.IO.File]::WriteAllText($Out, $sb.ToString(), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "wrote $Out ($($sb.Length) chars)"
