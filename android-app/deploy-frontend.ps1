param([switch]$DryRun)
$Bucket = "signbridge-pwa-prod"
$DistId = "E3NLAIAKU13KUB"
$env:VITE_API_BASE_URL = "https://api.signbridge.id.vn/api/v1"
$env:VITE_GOOGLE_CLIENT_ID = "500335223391-u3b3rgtufnnteehnrehaq589hd202em0.apps.googleusercontent.com"

function Check($msg) { if ($LASTEXITCODE -ne 0) { Write-Host "LOI: $msg" -ForegroundColor Red; exit 1 } }

aws sts get-caller-identity | Out-Null
Check "Credentials Lab het han, Start Lab lai va dan credentials moi"

npm ci;                Check "npm ci"
npm test -- --run;     Check "npm test"
npm run lint;          Check "npm run lint"
npm run build;         Check "npm run build"

$extra = @()
if ($DryRun) { $extra += "--dryrun"; Write-Host "== DRY RUN: chua thay doi gi tren S3 ==" -ForegroundColor Yellow }

# 1) assets co hash: cache 1 nam
aws s3 sync dist/assets "s3://$Bucket/assets" --delete --cache-control "public,max-age=31536000,immutable" @extra
Check "sync assets"

# 2) thu muc file nang khong co hash: cache 1 ngay
foreach ($d in "mediapipe","models","motion","videos","data","icons") {
  if (Test-Path "dist/$d") {
    aws s3 sync "dist/$d" "s3://$Bucket/$d" --delete --cache-control "public,max-age=86400" @extra
    Check "sync $d"
  }
}

# 3) file goc (index.html, sw.js, workbox, manifest...): no-cache, day len sau cung
$rootFiles = Get-ChildItem dist -File | Sort-Object { $_.Name -eq "index.html" }
foreach ($f in $rootFiles) {
  aws s3 cp $f.FullName "s3://$Bucket/$($f.Name)" --cache-control "no-cache" @extra
  Check "cp $($f.Name)"
}

# 4) invalidate
if (-not $DryRun) {
  aws cloudfront create-invalidation --distribution-id $DistId --paths "/index.html" "/sw.js" "/manifest.webmanifest" "/offline-assets.json" | Out-Null
  Check "invalidate"
  Write-Host "Deploy xong" -ForegroundColor Green
}
