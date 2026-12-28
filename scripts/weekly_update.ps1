# industry-chain weekly update: called by Task Scheduler every Wednesday 15:30.
# Refresh A-share quotes/financials -> data/quotes.json, then commit and push if changed.
$repo = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Definition)
Set-Location $repo
$py = "C:\Users\cindy\AppData\Local\Programs\Python\Python312\python.exe"
$env:PYTHONUTF8 = "1"
$log = "scripts\weekly.log"
"=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') start" | Out-File $log -Append -Encoding utf8
git pull --rebase *>> $log   # Kimi/Codex may have published new industries
& $py "scripts\update_quotes.py" *>> $log
if ($LASTEXITCODE -ne 0) { "update_quotes failed, exit $LASTEXITCODE" | Out-File $log -Append -Encoding utf8; exit 1 }
git add data/quotes.json *>> $log
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
  $d = Get-Date -Format 'yyyy-MM-dd'
  git commit -m "weekly quotes update $d" *>> $log
  git push *>> $log
  "pushed" | Out-File $log -Append -Encoding utf8
} else {
  "no change" | Out-File $log -Append -Encoding utf8
}
