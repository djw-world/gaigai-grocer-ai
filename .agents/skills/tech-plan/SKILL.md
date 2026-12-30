---
name: tech-plan
description: Audit the codebase and turn an approved PRD into a concrete, milestone-based technical implementation plan before coding begins.
---
# Skill: Tech Plan (`/tech-plan`)

## Purpose

Bridge the gap between a locked PRD (`builds/pending/`) and code execution by mapping exact files, dependencies, and verification commands.

## Workflow

1. **Locate PRD:** Read the target PRD in `builds/pending/` (or the one specified by the user).
2. **Audit Repo:** Inspect existing files, package configs, test harnesses, and conventions so the plan reuses what already exists.
3. **Write Plan:** Follow `references/plan-checklist.md` and save the plan next to the PRD or as `builds/pending/<slug>-PLAN.md`.
4. **Confirm:** Present the plan for quick user review (or highlight any risks/trade-offs) before invoking `/autonomous-builder`.
