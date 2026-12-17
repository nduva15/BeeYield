<#
.SYNOPSIS
    Commits progress on a non-main branch (dev-sync), pushes it to GitHub,
    then merges it into main and fully syncs both branches.
.DESCRIPTION
    Full safe sync workflow for BeeYield:
    1. Never commits directly onto 'main' or 'master' (auto-switches to $TargetBranch).
    2. Stages & commits workspace progress on $TargetBranch (excluding secrets & supabase/.temp).
    3. Fetches origin, merges latest origin/main into $TargetBranch, and pushes origin/$TargetBranch.
    4. When -MergeToMain is enabled (default: $true), switches to 'main', syncs origin/main,
       merges $TargetBranch into 'main', pushes origin/main (never force-pushed), then switches
       back to $TargetBranch and syncs it with 'main' so all local & remote refs stay aligned.
#>
param(
    [string]$TargetBranch = "dev-sync",
    [string]$MainBranch = "main",
    [string]$Remote = "origin",
    [string]$CommitPrefix = "chore(auto-sync): save progress",
    [bool]$MergeToMain = $true
)

$ErrorActionPreference = "Stop"

# Hard safety guard: never allow $TargetBranch to be main or master
$blockedBranches = @("main", "master")
if ($blockedBranches -contains $TargetBranch.Trim().ToLowerInvariant()) {
    Write-Error "BLOCKED: TargetBranch cannot be '$TargetBranch'. Always commit on a non-main branch first."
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

    # 1. Ensure we are always committing on the non-main working branch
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

    if ($blockedBranches -contains $currentBranch.ToLowerInvariant()) {
        Write-Error "SAFETY ABORT: Active branch is still '$currentBranch'."
        exit 2
    }

    # 2. Stage & commit uncommitted progress on $currentBranch
    $committedFiles = 0
    $porcelain = @(git status --porcelain)
    if ($porcelain.Count -gt 0) {
        git add -A
        if ($LASTEXITCODE -ne 0) { exit 1 }

        # Guardrail: unstage secret files & transient CLI temp files
        $excludePatterns = @(".env", ".env.local", ".env.production", "*.pem", "*.key", "supabase/.temp")
        foreach ($pat in $excludePatterns) {
            git reset -q HEAD -- $pat 2>$null
        }

        $stagedFiles = @(git diff --cached --name-only)
        if ($stagedFiles.Count -gt 0) {
            $committedFiles = $stagedFiles.Count
            $timestamp = (Get-Date).ToString("yyyy-MM-dd HH:mm")
            $sampleNames = ($stagedFiles | Select-Object -First 3) -join ", "
            if ($committedFiles -gt 3) {
                $sampleNames = "$sampleNames +$($committedFiles - 3) more"
            }
            $commitMsg = "$CommitPrefix ($committedFiles files, $timestamp) - $sampleNames"

            git commit -m $commitMsg
            if ($LASTEXITCODE -ne 0) {
                Write-Error "git commit on '$currentBranch' failed."
                exit 1
            }
            Write-Output "Committed $committedFiles file(s) onto '$currentBranch'."
        }
    }

    # Discard transient supabase/.temp/cli-latest dirtiness so branch checkouts stay clean
    git checkout -- "supabase/.temp/cli-latest" 2>$null

    # 3. Fetch remote refs and sync $currentBranch with latest origin/main
    git fetch $Remote $MainBranch $currentBranch 2>$null
    if ($LASTEXITCODE -ne 0) {
        git fetch $Remote $MainBranch
        if ($LASTEXITCODE -ne 0) {
            Write-Error "git fetch from '$Remote' failed."
            exit 1
        }
    }

    git merge --no-edit "$Remote/$MainBranch"
    if ($LASTEXITCODE -ne 0) {
        git merge --abort 2>$null
        Write-Error "Merge conflict while syncing '$Remote/$MainBranch' into '$currentBranch'. Aborted cleanly."
        exit 1
    }

    # Push non-main branch first
    git push -u $Remote $currentBranch 2>$null
    if ($LASTEXITCODE -ne 0) {
        # If remote non-main branch diverged due to an upstream rebase, update non-main branch safely with lease
        git push --force-with-lease -u $Remote $currentBranch
        if ($LASTEXITCODE -ne 0) {
            Write-Error "git push to '$Remote/$currentBranch' failed."
            exit 1
        }
    }
    $branchSha = (git rev-parse --short HEAD).Trim()
    Write-Output "Pushed '$currentBranch' ($branchSha) to '$Remote/$currentBranch'."

    # 4. Merge $currentBranch into main, push origin/main, and re-sync $currentBranch
    if ($MergeToMain) {
        git checkout $MainBranch
        if ($LASTEXITCODE -ne 0) {
            git checkout $currentBranch 2>$null
            Write-Error "Failed to checkout '$MainBranch'."
            exit 1
        }

        git merge --no-edit "$Remote/$MainBranch"
        if ($LASTEXITCODE -ne 0) {
            git merge --abort 2>$null
            git checkout $currentBranch 2>$null
            Write-Error "Failed to sync local '$MainBranch' with '$Remote/$MainBranch'."
            exit 1
        }

        git merge --no-edit $currentBranch
        if ($LASTEXITCODE -ne 0) {
            git merge --abort 2>$null
            git checkout $currentBranch 2>$null
            Write-Error "Merge conflict merging '$currentBranch' into '$MainBranch'. Aborted cleanly and returned to '$currentBranch'."
            exit 1
        }

        # Never force-push main
        git push $Remote $MainBranch
        if ($LASTEXITCODE -ne 0) {
            git checkout $currentBranch 2>$null
            Write-Error "git push to '$Remote/$MainBranch' failed."
            exit 1
        }
        $mainSha = (git rev-parse --short HEAD).Trim()
        Write-Output "Merged '$currentBranch' into '$MainBranch' and pushed '$Remote/$MainBranch' ($mainSha)."

        # 5. Return to non-main working branch and fully sync it with main
        git checkout $currentBranch
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Merged main successfully, but failed to switch back to '$currentBranch'."
            exit 1
        }

        git merge --no-edit $MainBranch
        if ($LASTEXITCODE -eq 0) {
            $aheadSync = (git rev-list --count "$Remote/$currentBranch..HEAD" 2>$null).Trim()
            if ($aheadSync -and [int]$aheadSync -gt 0) {
                git push $Remote $currentBranch
            }
        }

        Write-Output "SUCCESS: Fully synced '$currentBranch' & '$MainBranch' at $mainSha ($committedFiles file(s) committed)."
    } else {
        Write-Output "SUCCESS: Committed & pushed '$currentBranch' ($branchSha) without merging to '$MainBranch'."
    }
}
finally {
    Pop-Location
}
