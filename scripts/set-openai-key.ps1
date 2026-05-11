$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $projectRoot ".env"

$secureKey = Read-Host "Paste your OpenAI API key" -AsSecureString
$plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR(
  [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
)

$model = Read-Host "Model name (press Enter for gpt-5.5)"
if ([string]::IsNullOrWhiteSpace($model)) {
  $model = "gpt-5.5"
}

@"
OPENAI_API_KEY=$plainKey
OPENAI_MODEL=$model
"@ | Set-Content -Path $envPath -Encoding UTF8

Write-Host "Saved .env with model $model"
Write-Host "Restart the backend with: npm start"
