# TUMA Firestore/Auth emulator test runner.
# Starts the Firebase emulators, waits for readiness, runs the requested vitest
# files serially (--no-file-parallelism: all rule tests share ONE emulator and each
# file's clearFirestore() would otherwise wipe other files' seeded data mid-run),
# then tears the emulators down.
#
# Usage (from package.json scripts):
#   npm run test:rules       -> all *.rules.test.ts files
#   npm run test:integration -> all test files incl. emulator integration suites
#
# -Group rules|integration : which named test group to run (files are listed
#   here rather than passed as CLI globs, whose quotes are stripped when
#   routed through npm -> powershell)
# -Emulators firestore|firestore,auth : which emulators to start
# -Integration : when set, exports TUMA_EMULATOR_INTEGRATION_TEST_MODE=true
param(
  [string]$Group = "rules",
  [string]$Emulators = "firestore",
  [switch]$Integration
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot\..

# Named test groups. Serial execution (--no-file-parallelism) is mandatory for
# rules tests: they all share ONE emulator and each file's clearFirestore()
# would otherwise wipe other files' seeded data mid-run.
$testGroups = @{
  rules       = @(
    'src/__tests__/adminRoleRules.rules.test.ts',
    'src/__tests__/clarificationAudit.rules.test.ts',
    'src/__tests__/emailVerificationRules.rules.test.ts',
    'src/__tests__/healthCheckRules.rules.test.ts',
    'src/__tests__/onlineProjectRules.rules.test.ts',
    'src/__tests__/onlineServiceListingRules.rules.test.ts',
    'src/__tests__/pilotConfigurationRules.rules.test.ts',
    'src/__tests__/runnerAndOpsTaskAuth.rules.test.ts',
    'src/__tests__/supportTicketRules.rules.test.ts',
    'src/__tests__/taskSubmissionIdempotencyRules.rules.test.ts'
  )
  integration = @('src/__tests__')
}

function Stop-PortListeners([int[]]$Ports) {
  foreach ($port in $Ports) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  }
}

# Free the emulator ports from any previous (orphaned) run
Stop-PortListeners @(8088, 9099, 4405, 5001)
Start-Sleep -Seconds 2

$emu = Start-Process -FilePath "npx.cmd" `
  -ArgumentList "firebase", "emulators:start", "--project", "demo-tumaapp", "--only", $Emulators `
  -PassThru -WindowStyle Hidden `
  -RedirectStandardOutput "emu_out.log" -RedirectStandardError "emu_err.log"

try {
  # Wait for the Firestore emulator port (always required by the rules tests)
  $ready = $false
  for ($i = 0; $i -lt 90; $i++) {
    Start-Sleep -Seconds 1
    if (Get-NetTCPConnection -LocalPort 8088 -State Listen -ErrorAction SilentlyContinue) { $ready = $true; break }
  }
  if (-not $ready) {
    Write-Output "EMULATOR_FAILED_TO_START (see emu_err.log)"
    exit 1
  }
  Write-Output "Emulators ready ($Emulators)"

  $env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088'
  $env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
  if ($Integration) {
    $env:TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true'
  }

  if (-not $testGroups.ContainsKey($Group)) {
    Write-Output "Unknown test group '$Group'. Valid groups: $($testGroups.Keys -join ', ')"
    exit 1
  }

  $files = $testGroups[$Group]
  npx vitest run --no-file-parallelism @($files)
  exit $LASTEXITCODE
}
finally {
  Stop-Process -Id $emu.Id -Force -ErrorAction SilentlyContinue
  Get-Process -Name java -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
