$ErrorActionPreference = 'Stop'

function Add-ToUserAndProcessPath {
  param([string]$Directory)

  if ([string]::IsNullOrWhiteSpace($Directory) -or -not (Test-Path -LiteralPath $Directory)) {
    return
  }

  $machinePath = [Environment]::GetEnvironmentVariable('PATH', 'Machine')
  $userPath = [Environment]::GetEnvironmentVariable('PATH', 'User')

  $combined = @($machinePath, $userPath) -join ';'
  $entries = $combined.Split(';') | Where-Object { $_ }
  if ($entries -notcontains $Directory) {
    $newUserPath = if ([string]::IsNullOrWhiteSpace($userPath)) { $Directory } else { "$userPath;$Directory" }
    [Environment]::SetEnvironmentVariable('PATH', $newUserPath, 'User')
  }

  if (($env:PATH.Split(';') | Where-Object { $_ }) -notcontains $Directory) {
    $env:PATH = "$env:PATH;$Directory"
  }
}

function Refresh-EnvironmentPath {
  $machinePath = [Environment]::GetEnvironmentVariable('PATH', 'Machine')
  $userPath = [Environment]::GetEnvironmentVariable('PATH', 'User')
  $env:PATH = @($machinePath, $userPath, $env:PATH) -join ';'
  $env:PATH = ($env:PATH.Split(';') | Select-Object -Unique) -join ';'
}

function Get-CommandPath {
  param([string]$Name)
  return (Get-Command $Name -ErrorAction SilentlyContinue | Select-Object -First 1).Source
}

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  Write-Host 'GitHub CLI was not found. Installing GitHub CLI with winget...'
  winget install --id GitHub.cli --exact --accept-package-agreements --accept-source-agreements
  Refresh-EnvironmentPath
}

if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
  throw 'winget is required to install Node.js and Python. Install App Installer from Microsoft Store, reopen the terminal, and rerun npm run setup:windows.'
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Node.js was not found. Installing the LTS version with winget...'
  winget install --id OpenJS.NodeJS.LTS --exact --scope user --accept-package-agreements --accept-source-agreements
  Refresh-EnvironmentPath

  $nodeDirs = @(
    "$env:LOCALAPPDATA\Programs\nodejs",
    "$env:ProgramFiles\nodejs",
    "${env:ProgramFiles(x86)}\nodejs"
  )
  foreach ($directory in $nodeDirs) {
    Add-ToUserAndProcessPath -Directory $directory
  }
  Refresh-EnvironmentPath
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Node.js was installed, but is not available on PATH. Close and reopen the terminal, then rerun npm run setup:windows.'
}

if (-not (Get-Command python -ErrorAction SilentlyContinue) -and -not (Get-Command py -ErrorAction SilentlyContinue)) {
  Write-Host 'Python was not found. Installing Python 3.12 with winget...'
  winget install --id Python.Python.3.12 --exact --scope user --accept-package-agreements --accept-source-agreements
  Refresh-EnvironmentPath

  $pythonRoots = @(
    "$env:LOCALAPPDATA\Programs\Python",
    "$env:LOCALAPPDATA\Microsoft\WindowsApps"
  )
  foreach ($root in $pythonRoots) {
    if (Test-Path -LiteralPath $root) {
      Get-ChildItem -LiteralPath $root -Directory -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^Python312|^Python3' } |
        ForEach-Object { Add-ToUserAndProcessPath -Directory $_.FullName }
    }
  }
  Refresh-EnvironmentPath
}

$pythonCommand = Get-CommandPath -Name 'python'
if (-not $pythonCommand) {
  $pythonCommand = Get-CommandPath -Name 'py'
}

if ($pythonCommand) {
  if ($pythonCommand -match '(?i)(^|\\)py\.exe$') {
    & py -m pip install --user -r requirements.txt
  } else {
    & python -m pip install --user -r requirements.txt
  }
} else {
  Write-Warning 'Python remains unavailable on PATH. PDF conversion may require a manual Python installation and terminal restart.'
}

Write-Host "Running npm install and building the application..."
npm install
npm run build

Write-Host "Starting UCAT Questionnaire at http://localhost:5173 ..."
npm run dev
