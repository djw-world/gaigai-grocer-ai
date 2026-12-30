---
name: autonomous-builder
description: Pick up the next approved PRD from builds/pending/, implement it end-to-end on a new Git branch, run verification tests, log results, and move it to done or failed.
---
# Skill: Autonomous Builder (`/autonomous-builder`)

## Purpose

Execute locked PRDs hands-off (manually triggered or via a scheduled `/automation` check) with full state tracking and logs.

## Workflow

1. **Check Queue:** Inspect `builds/pending/` sorted oldest-first.
   - If empty, exit cleanly with `"No pending PRDs."`
   - Pick **one** PRD file per run to keep branches and logs clean.
2. **Claim the Build:**
   - Run `bash .agents/skills/autonomous-builder/scripts/update-status.sh <slug> in-progress` (or move the PRD from `builds/pending/` to `builds/in-progress/` and update `builds/STATUS.md`).
3. **Prepare Branch:**
   - Read `AGENTS.md` and the full PRD (plus any paired `-PLAN.md`).
   - Create and switch to branch `agent/<prd-slug>`. Never commit directly to `main`.
4. **Execute Phased Plan:**
   - Implement each phase in order (Foundation -> Core -> Polish & Testing).
   - Commit logical checkpoints with clear messages.
   - Run linters, typechecks, and automated tests defined in the PRD's Success Criteria.
   - If a test fails, attempt to diagnose and fix up to 3 times before marking failed.
5. **Finalize State & Logs:**
   - Write a timestamped log to `builds/logs/<YYYYMMDD-HHMM>_<prd-slug>.md` containing status (`DONE` or `FAILED`), branch name, files changed, commands run, test outputs, and blockers.
   - **If all Success Criteria pass:** Move the PRD to `builds/done/` and update `builds/STATUS.md`.
   - **If blocked or failing after retries:** Do NOT force-merge or delete work. Move the PRD to `builds/failed/`, update `builds/STATUS.md`, and surface the exact blocker clearly.
