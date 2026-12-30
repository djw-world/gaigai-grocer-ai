# Technical Plan Checklist

Every technical plan should answer these before implementation begins:

- [ ] **Files to create / modify:** Exact relative paths listed.
- [ ] **Existing code reused:** Utilities, types, or libraries already in the repo.
- [ ] **Dependencies:** Any new packages required (with justification).
- [ ] **Edge cases & error handling:** Empty inputs, network failures, invalid state.
- [ ] **Verification commands:** Exact lint, typecheck, build, and test commands to run.
- [ ] **Rollback / branch strategy:** Dedicated branch `agent/<slug>`; never commit directly to `main`.
