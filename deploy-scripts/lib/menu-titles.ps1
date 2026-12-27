# Version: 1.0253
# menu-titles.ps1 — рисува заглавията на старт менюто с букви 14 пункта (терминалът сам може само двойно по-големи).
# Вход: списък „<вид>\t<номер>\t<текст>" (item | group). Изход: „<вид>|<номер>|<текст>\t<ширина>\t<png base64>".
param([string]$In, [string]$Out)
Add-Type -AssemblyName System.Drawing
$f = New-Object Drawing.Font 'Consolas', 14, ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Point)
$fmt = New-Object Drawing.StringFormat ([Drawing.StringFormat]::GenericTypographic); $fmt.FormatFlags = 'MeasureTrailingSpaces, NoWrap'
$blue = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(110,150,255)); $white = New-Object Drawing.SolidBrush ([Drawing.Color]::White); $pink = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255,175,215))
$probe = [Drawing.Graphics]::FromImage((New-Object Drawing.Bitmap 1,1)); $probe.TextRenderingHint = 'ClearTypeGridFit'
$res = foreach ($l in [IO.File]::ReadAllLines($In, [Text.Encoding]::UTF8)) {
  $k, $n, $t = $l.Split("`t", 3)
  $a = if ($k -eq 'item') { $n.PadLeft(4) + ') ' } else { '' }
  $wa = $probe.MeasureString($a, $f, 9999, $fmt).Width; $w = [int][Math]::Ceiling($wa + $probe.MeasureString($t, $f, 9999, $fmt).Width) + 4
  $b = New-Object Drawing.Bitmap $w, 36;   # = 2 реда текст от 11 пункта, иначе прозорецът ги разтяга
   $g = [Drawing.Graphics]::FromImage($b); $g.Clear([Drawing.Color]::Black); $g.TextRenderingHint = 'ClearTypeGridFit'
  if ($a) { $g.DrawString($a, $f, $blue, 0, 9, $fmt) }
  $g.DrawString($t, $f, $(if ($k -eq 'item') { $white } else { $pink }), [single]$wa, 9, $fmt); $g.Dispose()
  $m = New-Object IO.MemoryStream; $b.Save($m, [Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
  "$k|$n|$t`t$w`t" + [Convert]::ToBase64String($m.ToArray())
}
[IO.File]::WriteAllText($Out, ($res -join "`n") + "`n", (New-Object Text.UTF8Encoding $false))
