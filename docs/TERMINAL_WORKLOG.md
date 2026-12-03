# Terminal federation — worklog

Started: 2026-12-03. Direct main commits authorized. Canonical plan: https://github.com/rodverse/rodverse/blob/main/docs/module/federation/TERMINAL_WORKLOG.md.

Status vocabulary: planned, in progress, implemented (not verified), verified, blocked. Each increment records paths, commit links, test commands/results, deployment evidence, remaining risks and next step. Never mark production verified from source alone. No credentials or terminal payloads in logs.

## Local milestones

- [ ] 03: extract reusable UI/core and transport contract; preserve TouchTerminal and existing WASM execution; test key encoding and transport lifecycle.
- [ ] 04: publish standalone and federated terminal following docs/FEDERATION.md; validate manifest, CSS isolation and rollback.
- [ ] 05: mobile keyboard and ZLE profiles, real iPhone tests.
- [ ] 08: documentation playground integration.
- [ ] 09: remove duplicates after consumer acceptance.

Baseline: src/TouchTerminal.tsx, src/lib/terminal.ts, src/lib/touch-bridge.ts, apps/workflow. No implementation or runtime validation yet. Dependency: Rodverse steps 01–02.
