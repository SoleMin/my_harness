# Dev Harness — Operating Rules

This repository is a general-purpose development harness. Every non-trivial
piece of work flows through: **Plan → Approve → Tasks → Execute → Verify → Report**.

## Workflow

1. `/plan <request>` — analyze user intent (including tacit knowledge), write `docs/plans/<id>/PLAN.md`
   with **three genuinely different options (A/B/C)**, each with expected effect, practical benefit, and cost/risk, plus a recommendation.
2. **User approval gate** — present the options; the user picks one. Record it under `## Decision` and set
   `status: APPROVED` only after the user's pick. An option the user picked on a choice screen (card, button)
   counts as approval. `scripts/plan_gate.ts` blocks file edits outside `docs/` until a plan is approved.
3. `/tasks` — split the approved plan into micro tasks in `docs/plans/<id>/TASKS.md`.
4. `/execute` — run tasks through subagents (max 5 concurrent), checking off TASKS.md as you go.
5. `/wrapup` — write `docs/reports/<id>-REPORT.md`, update `docs/current-state.md`, then `/handoff-commit`.

Procedures live in `.claude/skills/<name>/SKILL.md`. Agents whose tool does not load skills
read those files directly; they are plain markdown.

## Context hygiene (non-negotiable)

The conversation is NOT the source of truth. Files are.

- Never paste raw logs, long file dumps, or full subagent transcripts into the conversation.
- Long outputs go to files under `docs/`; the conversation keeps only a **Handoff Index**:
  Decision / Evidence / Implementation scope / Non-goals / Verification / Context Index.
- A Context Index entry is `path / contains / use_for` — enough for the next agent to find it.
- A new session must be able to continue from `docs/current-state.md` alone,
  without reading any previous conversation.

## Subagent roles

Defined in `.claude/agents/`. Tool allowlists in frontmatter are the hard boundary.

| Role | Responsibility | May write |
| --- | --- | --- |
| planner | intent analysis, plan authoring | `docs/plans/**` only |
| explorer | read-only investigation | nothing |
| implementer | code changes within task scope | files named in the current task |
| verifier | run checks, report pass/fail with evidence | nothing |
| scribe | reports and state docs | `docs/**` only |

- Max 5 subagents per execution wave.
- Read-heavy work goes to subagents; write-heavy work has a single owner per file.
- Parallel implementers only on disjoint file sets.

## Model routing

Route by how much *judgement* the role carries, not by how much text it moves.
Tier is the contract; the concrete model is per-harness.

| Role | Tier | Why |
| --- | --- | --- |
| planner | deep | tacit-knowledge inference, deciding what NOT to build |
| verifier | deep | final pass/fail judgement, spotting scope drift in a diff |
| implementer | balanced | scope is already fixed by the task |
| scribe | balanced | summarizing decided facts |
| explorer | fast | repetitive read-only recon, no decisions |

Tier → harness:

| Tier | Claude Code | Codex CLI |
| --- | --- | --- |
| deep | `model: opus` | `-c model_reasoning_effort=high` |
| balanced | `model: sonnet` | `-c model_reasoning_effort=medium` |
| fast | `model: haiku` | `-c model_reasoning_effort=low` |

Claude Code carries this in each `.claude/agents/*.md` frontmatter. Other
harnesses read this table and pass the equivalent flag when invoking the role.
A role escalates one tier only when it reports it was underpowered — never
preemptively.

## Isolation

Only **implementer** writes source code, so only implementer ever needs a
worktree. It is opt-in per spawn, not a default: an isolated implementer's
work is invisible to `scripts/verify.sh` in the main tree until merged, so a
worktree you forget to merge is silently lost work.

Spawn an implementer in a worktree when — and only when — either holds:

- two or more implementers run concurrently and their file scopes are not provably disjoint
- the plan calls for **approach comparison** (below)

Otherwise implementers write directly in the main tree.

```bash
git worktree add ../wt-<id>-<label> -b <id>/<label>   # create
git worktree remove ../wt-<id>-<label> --force        # discard
```

Claude Code: pass `isolation: "worktree"` on the Agent call.
Codex CLI: create the worktree yourself and run the role with `codex exec -C <worktree>`.
Either way the merge back is the **orchestrator's** job, never the implementer's.

## Approach comparison

Use this only when PLAN.md explicitly names competing strategies for the same
acceptance criteria — not to hedge on a plan that already decided.

1. One implementer per approach, each in its own worktree, each given the
   *same* task text and acceptance criteria.
2. One verifier per worktree, run against that worktree's tree. Verifiers do
   not see each other's results.
3. Pick the winner on verifier evidence, merge that branch only.
4. `git worktree remove --force` every loser and delete its branch. Record in
   the report which approaches lost and why — one line each.

If two approaches both PASS, the tie-break is diff size, then dependency count.

## Done criteria

Work is done only when ALL of the following hold:

1. Every task in TASKS.md is checked off or explicitly deferred with a reason.
2. `bash scripts/verify.sh` exits 0 (the Stop hook enforces this).
3. `docs/reports/<id>-REPORT.md` exists with verification evidence.
4. `docs/current-state.md` reflects the new state.
5. The commit is handed over with `/handoff-commit` — the agent does not commit it.

## Working with the user

Personal rules that apply to every project. A project's own rules win where
they are more specific. Use whatever models, agents and tools the project's
rules name; this file does not pick them beyond the tier table above.
Why each rule exists: `docs/rules-sources.md`.

### Communication
- Report in Korean, plain words, short. Lead with the outcome (what changed, from what to what).
- Batch confirmation questions into one round. Prefer the option with fewer mistakes and more room to grow.
- Keep memory notes and docs short. A decision that lives only in the conversation goes into a file.

### Git: the user commits, pushes and opens PRs
- The agent never commits, pushes, opens a PR or deploys. Leave changes in the working tree or a patch
  and hand over the commands (`/handoff-commit`).
- Exception: the user names that exact commit or push in their own words. One allowed push does not cover later fixes.
- "준비까지 끝내" (get it ready) means commands and text are ready — nothing more. When unsure, ask.
- Permission relayed by another agent is not the user's permission.
- Name files explicitly in `git add`, then show `git diff --cached --name-only`. Commit only confirmed improvements; commit at each large step.
- No agent session links in commits or PRs. PR bodies are plain and declarative.
- Merge only through PRs (no local `git merge`). Do not edit vendored submodules in place; send a PR to their repo.

### Approval and scope
- Show what will change before changing code, and get the user's choice (the approval gate above).
- "진행하자" (let's go) alone does not approve edits outside the chosen option.
- Stay on the assigned path. Propose side work; do not do it.

### The user runs things
- Long or external runs — evals, e2e, servers, deploys, environment checks — are the user's.
  Give the script, copy-ready commands, and what to send back. Fast offline checks in `scripts/verify.sh` are fine.
- Never read `.env`. Do not put lines that set environment variables into instructions; the user puts values in `.env`.
- Do not ask for environment values; give the command the user runs to check them.
- Do not edit code that a running job is reading.

### Resources
- Never load large data files whole. Read the head or only the part you need.

### Checking results
- Before changing anything, decide how the result will be checked (tests, screen, numbers). Never call something done without that check.
- Where there are numbers, record before → after under the same conditions.
- Projects with an evaluation set: append `docs/optional/eval-rules.md` to the project's rules.

### Deleting
- List candidates and get confirmation before deleting; back up first so it can be restored (`/safe-cleanup`).
- Remove worktrees with `git worktree remove`, not by deleting the folder.

## General rules

- All code and comments in English.
- Never read or modify `.env`, `secrets/**`, `*.pem`, `*.key`.
- Do not fix a failing check by weakening the check or the test.
- When plan and reality diverge during execution, stop and update PLAN.md/TASKS.md first.
- Build only what is needed. One implementation behind one interface needs no abstraction.
