<#
.SYNOPSIS
  Sincroniza el estado entre Claude Code y ChatGPT Codex para OLEA / AMOH.
.DESCRIPTION
  git fetch --prune, compara main con las ramas codex/* y claude/*, refresca la sección
  "Estado automático" de AGENT_SYNC_STATE.md e imprime un bloque de contexto para pegar en Codex.
  Nunca imprime secretos: solo informa si OPENAI_API_KEY existe (sí/no).
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/sync_agents.ps1 -Build
#>
param([switch]$Build)
$ErrorActionPreference = 'Stop'
$root = git rev-parse --show-toplevel
Set-Location $root

git fetch origin --prune | Out-Null
$branch = git branch --show-current
$mainHead = git log -1 --format='%h %s' origin/main
$now = (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd HH:mm') + ' UTC'

$rows = @()
foreach ($ref in (git for-each-ref --format='%(refname:short)' refs/remotes/origin/codex refs/remotes/origin/claude)) {
  $counts = (git rev-list --left-right --count "origin/main...$ref") -split '\s+'
  $last = git log -1 --format='%h %cs %s' $ref
  $rows += "| $ref | $($counts[1]) | $($counts[0]) | $last |"
}

$buildStatus = 'no ejecutado (usa -Build)'
if ($Build) {
  pnpm --filter '@amoh/web' build *> $null
  $buildStatus = if ($LASTEXITCODE -eq 0) { 'pnpm build OK' } else { "pnpm build FALLÓ ($LASTEXITCODE)" }
}
$openai = if ([string]::IsNullOrEmpty($env:OPENAI_API_KEY)) { 'no' } else { 'sí' }
$dirty = (git status --porcelain | Measure-Object).Count

$block = @"
<!-- sync_agents.ps1:start -->
- Actualizado: $now
- Rama local: $branch · cambios sin commit: $dirty
- origin/main: $mainHead
- Build: $buildStatus
- OPENAI_API_KEY presente: $openai

| Rama remota | adelante de main | detrás de main | último commit |
|---|---|---|---|
$($rows -join "`n")
<!-- sync_agents.ps1:end -->
"@

$statePath = Join-Path $root 'AGENT_SYNC_STATE.md'
$state = Get-Content $statePath -Raw -Encoding UTF8
$pattern = '(?s)<!-- sync_agents\.ps1:start -->.*?<!-- sync_agents\.ps1:end -->'
$state = [regex]::Replace($state, $pattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $block })
[System.IO.File]::WriteAllText($statePath, $state, (New-Object System.Text.UTF8Encoding($false)))

$handoff = (Select-String -Path $statePath -Pattern '^- \[' | Select-Object -Last 1).Line
Write-Host "===== CONTEXTO PARA CHATGPT CODEX (pegar tal cual) ====="
Write-Host "Repositorio: juanshuertas/antarctic-maritime-observation-hub · rama activa: $branch"
Write-Host "origin/main: $mainHead"
Write-Host "Último handoff: $handoff"
Write-Host "Lee AGENTS.md y AGENT_SYNC_STATE.md antes de editar; respeta la tabla de elementos bloqueados."
Write-Host "========================================================="
