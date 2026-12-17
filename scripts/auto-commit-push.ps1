<#
.SYNOPSIS
    Commits progress on a non-main branch (dev-sync), pushes it to GitHub,
    then merges/fast-forwards into main and fully syncs all local & remote refs
    WITHOUT ever switching working-tree branches.
.DESCRIPTION
    Full safe sync workflow for BeeYield (Windows PowerShell 5.1 & concurrent-editor safe):
    1. Never commits directly onto 'main' or 'master' (auto-switches to $TargetBranch).
    2. Stages & commits workspace progress on $TargetBranch (excluding secrets & supabase/.temp).
    3. Fetches origin/main, merges latest origin/main into $TargetBranch so HEAD is a clean
       fast-forward descendant of origin/main, and pushes origin/$TargetBranch.
    4. When -MergeToMain is enabled (default: $true), pushes the verified commit to origin/main
       via non-force refspec (HEAD:refs/heads/main) and updates local main ref without checking
       out main - preventing collisions with active IDE tabs or concurrent edits.
#>
param(
    [string]$TargetBranch = "dev-sync",
    [string]$MainBranch = "main",
    [string]$Remote = "origin",
    [string]$CommitPrefix = "chore(auto-sync): save progress",
    [bool]$MergeToMain = $true
)

# Use Continue so normal git stderr progress lines never throw PowerShell 5.1 NativeCommandError.
$ErrorActionPreference = "Continue"

function Invoke-Git {
    param([Parameter(Mandatory=$true)][string[]]$GitArgs)
    & git @GitArgs 2>&1 | ForEach-Object { Write-Host "$_" }
    return $LASTEXITCODE
}

# Hard safety guard: never allow $TargetBranch to be main or master
$blockedBranches = @("main", "master")
if ($blockedBranches -contains $TargetBranch.Trim().ToLowerInvariant()) {
    Write-Output "BLOCKED: TargetBranch cannot be '$TargetBranch'. Always commit on a non-main branch first."
    exit 2
}

$repoRoot = ((& git rev-parse --show-toplevel 2>$null) -join "").Trim()
if (-not $repoRoot -or $LASTEXITCODE -ne 0) {
    Write-Output "ERROR: Not inside a Git repository."
    exit 1
}

Push-Location $repoRoot
try {
    $currentBranch = ((& git branch --show-current) -join "").Trim()

    # 1. Ensure we are always committing on the non-main working branch
    if (-not $currentBranch -or ($blockedBranches -contains $currentBranch.ToLowerInvariant())) {
        Write-Output "Currently on '$currentBranch' - switching to non-main branch '$TargetBranch'..."
        & git show-ref --verify --quiet "refs/heads/$TargetBranch"
        if ($LASTEXITCODE -eq 0) {
            $rc = Invoke-Git @("checkout", $TargetBranch)
        } else {
            $rc = Invoke-Git @("checkout", "-b", $TargetBranch)
        }
        if ($rc -ne 0) {
            Write-Output "ERROR: Failed to switch to branch '$TargetBranch'."
            exit 1
        }
        $currentBranch = ((& git branch --show-current) -join "").Trim()
    }

    if ($blockedBranches -contains $currentBranch.ToLowerInvariant()) {
        Write-Output "SAFETY ABORT: Active branch is still '$currentBranch'."
        exit 2
    }

    # 2. Stage & commit uncommitted progress on $currentBranch
    $committedFiles = 0
    $porcelain = @(& git status --porcelain)
    if ($porcelain.Count -gt 0) {
        $rc = Invoke-Git @("add", "-A")
        if ($rc -ne 0) { exit 1 }

        # Guardrail: unstage secret files & transient CLI temp files
        $excludePatterns = @(".env", ".env.local", ".env.production", "*.pem", "*.key", "supabase/.temp")
        foreach ($pat in $excludePatterns) {
            & git reset -q HEAD -- $pat 2>$null | Out-Null
        }

        $stagedFiles = @(& git diff --cached --name-only)
        if ($stagedFiles.Count -gt 0) {
            $committedFiles = $stagedFiles.Count
            $timestamp = (Get-Date).ToString("yyyy-MM-dd HH:mm")
            $sampleNames = ($stagedFiles | Select-Object -First 3) -join ", "
            if ($committedFiles -gt 3) {
                $sampleNames = "$sampleNames +$($committedFiles - 3) more"
            }
            $commitMsg = "$CommitPrefix ($committedFiles files, $timestamp) - $sampleNames"

            $rc = Invoke-Git @("commit", "-m", $commitMsg)
            if ($rc -ne 0) {
                Write-Output "ERROR: git commit on '$currentBranch' failed."
                exit 1
            }
            Write-Output "Committed $committedFiles file(s) onto '$currentBranch'."
        }
    }

    # 3. Fetch latest origin/main and merge into $currentBranch so HEAD is a clean fast-forward descendant of origin/main
    $rc = Invoke-Git @("fetch", $Remote, $MainBranch)
    if ($rc -ne 0) {
        Write-Output "ERROR: git fetch '$Remote/$MainBranch' failed."
        exit 1
    }

    $rc = Invoke-Git @("merge", "--no-edit", "$Remote/$MainBranch")
    if ($rc -ne 0) {
        & git merge --abort 2>$null | Out-Null
        Write-Output "ERROR: Merge conflict while syncing '$Remote/$MainBranch' into '$currentBranch'. Aborted cleanly."
        exit 1
    }

    # Push non-main branch first
    $rc = Invoke-Git @("push", "-u", $Remote, $currentBranch)
    if ($rc -ne 0) {
        $rc = Invoke-Git @("push", "--force-with-lease", "-u", $Remote, $currentBranch)
        if ($rc -ne 0) {
            Write-Output "ERROR: git push to '$Remote/$currentBranch' failed."
            exit 1
        }
    }
    $syncSha = ((& git rev-parse --short HEAD) -join "").Trim()
    Write-Output "Pushed '$currentBranch' ($syncSha) to '$Remote/$currentBranch'."

    # 4. Merge/fast-forward into main & push origin/main WITHOUT touching working tree
    if ($MergeToMain) {
        $rc = Invoke-Git @("push", $Remote, "HEAD:refs/heads/$MainBranch")
        if ($rc -ne 0) {
            # One retry in case origin/main moved during our push
            Write-Output "Remote '$MainBranch' advanced - fetching, merging into '$currentBranch', and retrying once..."
            $rc = Invoke-Git @("fetch", $Remote, $MainBranch)
            if ($rc -ne 0) { exit 1 }
            $rc = Invoke-Git @("merge", "--no-edit", "$Remote/$MainBranch")
            if ($rc -ne 0) {
                & git merge --abort 2>$null | Out-Null
                Write-Output "ERROR: Merge conflict on retry. Aborted cleanly on '$currentBranch'."
                exit 1
            }
            $rc = Invoke-Git @("push", "-u", $Remote, $currentBranch)
            if ($rc -ne 0) { exit 1 }
            $rc = Invoke-Git @("push", $Remote, "HEAD:refs/heads/$MainBranch")
            if ($rc -ne 0) {
                Write-Output "ERROR: Failed to push merged HEAD to '$Remote/$MainBranch'."
                exit 1
            }
        }

        # Sync local main ref & origin/main tracking ref to match HEAD cleanly (zero working-tree switch)
        $fullHead = ((& git rev-parse HEAD) -join "").Trim()
        & git branch -f $MainBranch $fullHead 2>$null | Out-Null
        & git update-ref "refs/remotes/$Remote/$MainBranch" $fullHead 2>$null | Out-Null

        $syncSha = ((& git rev-parse --short HEAD) -join "").Trim()
        Write-Output "SUCCESS: Fully synced '$currentBranch', '$Remote/$currentBranch', '$MainBranch', and '$Remote/$MainBranch' at $syncSha ($committedFiles file(s) committed)."
    } else {
        Write-Output "SUCCESS: Committed & pushed '$currentBranch' ($syncSha) without merging to '$MainBranch'."
    }
}
finally {
    Pop-Location
}
