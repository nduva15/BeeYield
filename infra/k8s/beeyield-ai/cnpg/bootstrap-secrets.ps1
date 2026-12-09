<#
.SYNOPSIS
  Bootstraps CloudNativePG secrets in namespace `beeyield-ai` without writing
  plaintext credentials to Git. Supports direct `kubectl apply` or `kubeseal`.

.EXAMPLE
  $env:S3_ACCESS_KEY_ID="minio-key"; $env:S3_ACCESS_SECRET_KEY="minio-secret"
  .\infra\k8s\beeyield-ai\cnpg\bootstrap-secrets.ps1
#>
param(
    [string]$Namespace = "beeyield-ai",
    [string]$AppUsername = "beeyield_ai_app",
    [string]$AppPassword = $env:CNPG_APP_PASSWORD,
    [string]$S3AccessKeyId = $env:S3_ACCESS_KEY_ID,
    [string]$S3AccessSecretKey = $env:S3_ACCESS_SECRET_KEY,
    [switch]$SealOnly,
    [string]$SealedOutputPath = "infra/k8s/beeyield-ai/cnpg/sealed-secrets.yaml"
)

$ErrorActionPreference = "Stop"

if (-not $AppPassword) {
    # Generate a 32-byte URL-safe cryptographic password
    $bytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $AppPassword = [Convert]::ToBase64String($bytes).Replace("+", "-").Replace("/", "_").TrimEnd("=")
    Write-Host "Generated strong random password for $AppUsername." -ForegroundColor Cyan
}

if (-not $S3AccessKeyId -or -not $S3AccessSecretKey) {
    throw "Set S3_ACCESS_KEY_ID and S3_ACCESS_SECRET_KEY environment variables (or pass -S3AccessKeyId / -S3AccessSecretKey)."
}

$appSecretYaml = kubectl create secret generic beeyield-pg-app-credentials `
    --namespace $Namespace `
    --type kubernetes.io/basic-auth `
    --from-literal="username=$AppUsername" `
    --from-literal="password=$AppPassword" `
    --dry-run=client -o yaml

$s3SecretYaml = kubectl create secret generic beeyield-wal-s3-credentials `
    --namespace $Namespace `
    --from-literal="ACCESS_KEY_ID=$S3AccessKeyId" `
    --from-literal="ACCESS_SECRET_KEY=$S3AccessSecretKey" `
    --dry-run=client -o yaml

$combined = "$appSecretYaml`n---`n$s3SecretYaml"

if ($SealOnly) {
    $combined | kubeseal --format yaml | Set-Content -Path $SealedOutputPath -Encoding UTF8
    Write-Host "Wrote SealedSecrets to $SealedOutputPath (safe to commit to Git)." -ForegroundColor Green
} else {
    kubectl create namespace $Namespace --dry-run=client -o yaml | kubectl apply -f -
    $combined | kubectl apply -f -
    Write-Host "Applied CNPG secrets directly to namespace $Namespace." -ForegroundColor Green
}
