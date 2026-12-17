<#
.SYNOPSIS
    Automatically commits and pushes workspace progress to a non-main GitHub branch.
.DESCRIPTION
    Safety-first auto-sync script for BeeYield:
    - Hard-blocks pushing to 'main' or 'master' under all circumstances.
    - If currently on 'main' or 'master', automatically switches to or creates the
      non-main target branch (default: 'dev-sync').
    - Never commits .env / secret key files.
    - Exits cleanly (code 0) when there are no uncommitted changes.
#>
param(
    [string]$TargetBranch = "dev-sync",
    [string]$Remote = "origin",
    [string]$CommitPrefix = "chore(auto-sync): save progress"
)

$ErrorActionPreference = "Stop"

# Hard safety guard: never allow targeting main or master
$blockedBranches = @("main", "master")
if ($blockedBranches -contains $TargetBranch.Trim().ToLowerInvariant()) {
    Write-Error "BLOCKED: TargetBranch cannot be '$TargetBranch'. Refusing to commit or push to main/master."
    exit 2
}

$repoRoot = (git rev-parse --show-toplevel 2>$null)
if (-not $repoRoot -or $LASTEXITCODE -ne 0) {
    Write-Error "Not inside a Git repository."
    exit 1
}

Push-Location $repoRoot
try {
    $currentBranch = (git branch --show-current).Trim()

    # Ensure we are never committing onto main/master
    if (-not $currentBranch -or ($blockedBranches -contains $currentBranch.ToLowerInvariant())) {
        Write-Output "Currently on '$currentBranch' - switching to non-main branch '$TargetBranch'..."
        git show-ref --verify --quiet "refs/heads/$TargetBranch"
        if ($LASTEXITCODE -eq 0) {
            git checkout $TargetBranch
        } else {
            git checkout -b $TargetBranch
        }
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Failed to switch to branch '$TargetBranch'."
            exit 1
        }
        $currentBranch = (git branch --show-current).Trim()
    }

    # Final double-check before any commit/push
    if ($blockedBranches -contains $currentBranch.ToLowerInvariant()) {
        Write-Error "SAFETY ABORT: Active branch is still '$currentBranch'. Never pushing to main/master."
        exit 2
    }

    $porcelain = @(git status --porcelain)
    if ($porcelain.Count -eq 0) {
        Write-Output "No uncommitted changes on '$currentBranch'. Checking if unpushed commits exist..."
        git rev-parse --verify "$Remote/$currentBranch" 2>$null | Out-Null
        if ($LASTEXITCODE -ne 0) {
            git push -u $Remote $currentBranch
            if ($LASTEXITCODE -ne 0) { exit 1 }
            Write-Output "Pushed branch '$currentBranch' to '$Remote/$currentBranch'."
        } else {
            $aheadCount = (git rev-list --count "$Remote/$currentBranch..HEAD").Trim()
            if ([int]$aheadCount -gt 0) {
                git push -u $Remote $currentBranch
                if ($LASTEXITCODE -ne 0) { exit 1 }
                Write-Output "Pushed $aheadCount existing commit(s) to '$Remote/$currentBranch'."
            } else {
                Write-Output "Working tree clean and '$Remote/$currentBranch' is up to date."
            }
        }
        exit 0
    }

    # Stage all changes
    git add -A
    if ($LASTEXITCODE -ne 0) { exit 1 }

    # Guardrail: unstage common secret/env files if accidentally matched
    $secretPatterns = @(".env", ".env.local", ".env.production", "*.pem", "*.key")
    foreach ($pat in $secretPatterns) {
        git reset -q HEAD -- $pat 2>$null
    }

    $stagedFiles = @(git diff --cached --name-only)
    if ($stagedFiles.Count -eq 0) {
        Write-Output "No safe changes staged for commit on '$currentBranch'."
        exit 0
    }

    $timestamp = (Get-Date).ToString("yyyy-MM-dd HH:mm")
    $fileCount = $stagedFiles.Count
    $sampleNames = ($stagedFiles | Select-Object -First 3) -join ", "
    if ($fileCount -gt 3) {
        $sampleNames = "$sampleNames +$($fileCount - 3) more"
    }
    $commitMsg = "$CommitPrefix ($fileCount files, $timestamp) - $sampleNames"

    git commit -m $commitMsg
    if ($LASTEXITCODE -ne 0) {
        Write-Error "git commit failed."
        exit 1
    }

    # Push strictly to the non-main branch
    git push -u $Remote $currentBranch
    if ($LASTEXITCODE -ne 0) {
        Write-Error "git push to '$Remote/$currentBranch' failed."
        exit 1
    }

    $shortSha = (git rev-parse --short HEAD).Trim()
    Write-Output "SUCCESS: Committed $shortSha ($fileCount files) and pushed to $Remote/$currentBranch (main untouched)."
}
finally {
    Pop-Location
}
