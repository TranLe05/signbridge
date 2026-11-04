param(
  [string]$Db = "signbridge",
  [string]$Dir = "E:\Data_D\Sign-Bridge\backups",
  [int]$Keep = 14,
  [string]$Pg = "C:\Program Files\PostgreSQL\18\bin"      
)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $Dir | Out-Null
$file = Join-Path $Dir ("{0}_{1:yyyyMMdd_HHmmss}.dump" -f $Db, (Get-Date))

& "$Pg\pg_dump.exe" -h 127.0.0.1 -U postgres -Fc -f $file $Db
if ($LASTEXITCODE -ne 0) { throw "pg_dump lỗi" }
& "$Pg\pg_restore.exe" --list $file | Out-Null
if ($LASTEXITCODE -ne 0) { throw "file dump không đọc được" }
if ((Get-Item $file).Length -lt 20000) { throw "file dump nhỏ bất thường" }

Get-ChildItem $Dir -Filter "${Db}_*.dump" | Sort-Object LastWriteTime -Descending |
  Select-Object -Skip $Keep | Remove-Item
"OK $file ($([math]::Round((Get-Item $file).Length / 1KB)) KB)"