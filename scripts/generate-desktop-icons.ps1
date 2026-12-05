$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$repositoryRoot = Split-Path $PSScriptRoot -Parent
$config = Get-Content (Join-Path $repositoryRoot 'app.json') -Raw | ConvertFrom-Json
$sourceRelative = $config.expo.android.adaptiveIcon.foregroundImage -replace '^\./', ''
$sourcePath = Join-Path $repositoryRoot $sourceRelative
$background = $config.expo.android.adaptiveIcon.backgroundColor
$outputDirectory = Join-Path $repositoryRoot 'desktop/assets'
New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
$sourceImage = [Drawing.Image]::FromFile($sourcePath)

function Get-IconPng([int]$size) {
    $bitmap = [Drawing.Bitmap]::new($size, $size)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $stream = [IO.MemoryStream]::new()
    try {
        $graphics.Clear([Drawing.ColorTranslator]::FromHtml($background))
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $graphics.DrawImage($sourceImage, 0, 0, $size, $size)
        $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
        return ,$stream.ToArray()
    } finally {
        $stream.Dispose()
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

function Write-NetworkUInt32($stream, [uint32]$value) {
    $bytes = [BitConverter]::GetBytes($value)
    if ([BitConverter]::IsLittleEndian) { [Array]::Reverse($bytes) }
    $stream.Write($bytes, 0, 4)
}

try {
    $pngs = @{}
    foreach ($size in @(16, 24, 32, 48, 64, 128, 256, 512, 1024)) {
        $pngs[$size] = Get-IconPng $size
    }
    [IO.File]::WriteAllBytes((Join-Path $outputDirectory 'icon.png'), $pngs[1024])

    $sizes = @(16, 24, 32, 48, 64, 128, 256)
    $icoFrames = @{}
    foreach ($size in $sizes) {
        if ($size -eq 256) { $icoFrames[$size] = $pngs[$size]; continue }
        # Classic DIB frames keep small icons compatible with Windows shell,
        # installer and System.Drawing consumers; the 256px frame uses PNG.
        $pngStream = [IO.MemoryStream]::new([byte[]]$pngs[$size])
        $bitmap = [Drawing.Bitmap]::new($pngStream)
        $dib = [IO.MemoryStream]::new()
        $dibWriter = [IO.BinaryWriter]::new($dib)
        try {
            $dibWriter.Write([uint32]40)
            $dibWriter.Write([int32]$size)
            $dibWriter.Write([int32]($size * 2))
            $dibWriter.Write([uint16]1)
            $dibWriter.Write([uint16]32)
            for ($i = 0; $i -lt 6; $i++) { $dibWriter.Write([uint32]0) }
            for ($y = $size - 1; $y -ge 0; $y--) {
                for ($x = 0; $x -lt $size; $x++) { $dibWriter.Write([int32]$bitmap.GetPixel($x, $y).ToArgb()) }
            }
            $maskLength = [int]([Math]::Ceiling($size / 32) * 4 * $size)
            $dibWriter.Write([byte[]]::new($maskLength))
            $icoFrames[$size] = $dib.ToArray()
        } finally { $dibWriter.Dispose(); $dib.Dispose(); $bitmap.Dispose(); $pngStream.Dispose() }
    }
    $stream = [IO.MemoryStream]::new()
    $writer = [IO.BinaryWriter]::new($stream)
    try {
        $writer.Write([uint16]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]$sizes.Count)
        $offset = 6 + 16 * $sizes.Count
        foreach ($size in $sizes) {
            $dimension = if ($size -eq 256) { 0 } else { $size }
            $writer.Write([byte]$dimension)
            $writer.Write([byte]$dimension)
            $writer.Write([uint16]0)
            $writer.Write([uint16]1)
            $writer.Write([uint16]32)
            $writer.Write([uint32]$icoFrames[$size].Length)
            $writer.Write([uint32]$offset)
            $offset += $icoFrames[$size].Length
        }
        foreach ($size in $sizes) { $writer.Write([byte[]]$icoFrames[$size]) }
        [IO.File]::WriteAllBytes((Join-Path $outputDirectory 'icon.ico'), $stream.ToArray())
    } finally { $writer.Dispose(); $stream.Dispose() }

    $chunks = [ordered]@{ icp4 = 16; icp5 = 32; icp6 = 64; ic07 = 128; ic08 = 256; ic09 = 512; ic10 = 1024 }
    $stream = [IO.MemoryStream]::new()
    try {
        $length = 8
        foreach ($size in $chunks.Values) { $length += 8 + $pngs[$size].Length }
        $stream.Write([Text.Encoding]::ASCII.GetBytes('icns'), 0, 4)
        Write-NetworkUInt32 $stream $length
        foreach ($chunk in $chunks.GetEnumerator()) {
            $png = $pngs[$chunk.Value]
            $stream.Write([Text.Encoding]::ASCII.GetBytes($chunk.Key), 0, 4)
            Write-NetworkUInt32 $stream (8 + $png.Length)
            $stream.Write($png, 0, $png.Length)
        }
        [IO.File]::WriteAllBytes((Join-Path $outputDirectory 'icon.icns'), $stream.ToArray())
    } finally { $stream.Dispose() }

    $manifest = [ordered]@{
        source = $sourceRelative
        sourceSha256 = (Get-FileHash $sourcePath -Algorithm SHA256).Hash.ToLowerInvariant()
        background = $background
        files = [ordered]@{}
    }
    foreach ($name in @('icon.png', 'icon.ico', 'icon.icns')) {
        $manifest.files[$name] = (Get-FileHash (Join-Path $outputDirectory $name) -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    [IO.File]::WriteAllText((Join-Path $outputDirectory 'icon-source.json'), ($manifest | ConvertTo-Json -Depth 3) + "`n", [Text.UTF8Encoding]::new($false))
} finally { $sourceImage.Dispose() }
