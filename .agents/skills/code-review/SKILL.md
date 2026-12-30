---
name: code-review
description: Reviews code changes for bugs, edge cases, style consistency, and performance. Use when reviewing pull requests, feature branches, or verifying an autonomous build before merging.
---
# Skill: Code Review (`/code-review`)

## Workflow

When reviewing changes, check the following in order:

1. **Correctness:** Verify the implementation satisfies every Success Criterion in the PRD.
2. **Edge cases:** Check error handling, empty states, null/undefined paths, and boundary conditions.
3. **Security:** Confirm no hardcoded secrets, unsafe shell interpolation, or overly broad permissions.
4. **Style:** Match the repository's naming, folder layout, and architectural patterns.
5. **Output:** Summarize findings grouped by severity (**Blocker**, **Suggestion**, **Nit**), citing exact file paths and line numbers.
