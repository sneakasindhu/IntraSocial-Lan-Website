$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envPath = Join-Path $projectRoot '.env'
$schemaPath = Join-Path $projectRoot 'database\schema.sql'
$mysqlExe = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'

if (-not (Test-Path -LiteralPath $envPath)) {
  throw 'Create the project .env file before configuring MySQL.'
}
if (-not (Test-Path -LiteralPath $schemaPath)) {
  throw 'The existing database schema file was not found.'
}
if (-not (Test-Path -LiteralPath $mysqlExe)) {
  $mysqlCommand = Get-Command mysql.exe -ErrorAction SilentlyContinue
  if (-not $mysqlCommand) {
    throw 'mysql.exe was not found. Install MySQL Server or add its bin directory to PATH.'
  }
  $mysqlExe = $mysqlCommand.Source
}

$config = @{}
foreach ($line in [System.IO.File]::ReadAllLines($envPath)) {
  if ($line -match '^([A-Z_]+)=(.*)$') {
    $config[$matches[1]] = $matches[2]
  }
}

$database = $config['DB_NAME']
$dbUser = $config['DB_USER']
$dbPassword = $config['DB_PASSWORD']
$dbHost = $config['DB_HOST']
$dbPort = $config['DB_PORT']

if ($database -notmatch '^[A-Za-z0-9_]+$' -or
    $dbUser -notmatch '^[A-Za-z0-9_]{1,32}$' -or
    $dbPassword -notmatch '^[A-Za-z0-9_-]{16,72}$') {
  throw 'DB_NAME, DB_USER, or DB_PASSWORD in .env is missing or has an unsupported format.'
}
if ($dbHost -notin @('localhost', '127.0.0.1', '::1')) {
  throw 'This local setup script only supports a loopback MySQL host.'
}
if ($dbPort -notmatch '^\d{1,5}$' -or [int]$dbPort -lt 1 -or [int]$dbPort -gt 65535) {
  throw 'DB_PORT in .env must be a valid TCP port.'
}

function Invoke-MySql {
  param(
    [Parameter(Mandatory = $true)][string]$User,
    [Parameter(Mandatory = $true)][string]$Password,
    [Parameter(Mandatory = $true)][string]$Sql
  )

  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = $mysqlExe
  $startInfo.Arguments = "--protocol=TCP --host=$dbHost --port=$dbPort --user=$User --batch --skip-column-names"
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardInput = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  $startInfo.EnvironmentVariables['MYSQL_PWD'] = $Password

  $process = New-Object System.Diagnostics.Process
  $process.StartInfo = $startInfo
  if (-not $process.Start()) {
    throw 'Could not start the MySQL client.'
  }

  $stdoutTask = $process.StandardOutput.ReadToEndAsync()
  $stderrTask = $process.StandardError.ReadToEndAsync()
  $process.StandardInput.Write($Sql)
  $process.StandardInput.Close()
  $process.WaitForExit()

  $output = $stdoutTask.GetAwaiter().GetResult()
  [void]$stderrTask.GetAwaiter().GetResult()
  if ($process.ExitCode -ne 0) {
    throw "MySQL operation failed (exit code $($process.ExitCode)). Check the local service, root password, and .env settings; no credentials were printed."
  }
  return $output.Trim()
}

$rootPassword = Read-Host 'Enter the local MySQL root password (input is hidden)' -AsSecureString
$passwordPointer = [IntPtr]::Zero
try {
  $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($rootPassword)
  $rootPlainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  $schema = [System.IO.File]::ReadAllText($schemaPath)
  $accountSql = @"

CREATE USER IF NOT EXISTS '$dbUser'@'localhost' IDENTIFIED BY '$dbPassword';
ALTER USER '$dbUser'@'localhost' IDENTIFIED BY '$dbPassword';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON ``$database``.* TO '$dbUser'@'localhost';
"@
  [void](Invoke-MySql -User 'root' -Password $rootPlainPassword -Sql ($schema + $accountSql))
} finally {
  if ($passwordPointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  }
  $rootPlainPassword = $null
  $rootPassword = $null
}

$tableCount = Invoke-MySql -User $dbUser -Password $dbPassword -Sql @"
USE ``$database``;
SELECT COUNT(*)
FROM information_schema.tables
WHERE table_schema = '$database'
  AND table_name IN ('roles', 'departments', 'users', 'employee_profiles', 'password_reset_tokens', 'audit_logs');
"@
if ([int]$tableCount -ne 6) {
  throw "MySQL login succeeded, but the expected schema is incomplete (found $tableCount of 6 tables)."
}

Write-Output 'MySQL connection verified; existing authentication schema is present. No credentials were displayed.'
