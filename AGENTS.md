# CLAUDE.md

## Commands

```bash
bun run check        # everything: types, oxlint, prettier, bun test, fmt, clippy, cargo test
bun test <file>      # one TS test file
bun run tauri:dev    # desktop app; builds the sidecar once, at launch
bun run dev          # UI only, on src/lib/ipcMock.ts (?mock=fresh | ready | update)
```

Cargo runs from `src-tauri/`. `cargo test -- --ignored commands::` runs the
whole learner loop against the sidecar's fake provider (`OGMIOS_FAKE=1`).
`OGMIOS_AGENT_CMD="bun sidecar/main.ts"` makes Rust spawn the sidecar from source.

A running `tauri:dev` keeps the sidecar it launched with: after a change in
`sidecar/` or `shared/`, relaunch it, and tell the user to, or the app runs
the old one.

## Releases

- Nobody writes a version: the PR title decides it and release-please raises
  `package.json`, `src-tauri/Cargo.toml` and `Cargo.lock`. A release stays a
  draft until both builds and the `latest.json` installed apps update from
  are attached.
- Nabu generates `release.yml`, `CONTRIBUTING.md` and the PR template from
  `.github/repo-rules.json`: edit that and re-render. `CONTRIBUTING.md` holds
  branches and PR format; load `uncontributing` before a branch, commit or PR.
- Never regenerate or commit the updater key (`~/.tauri/ogmios.key`, secrets
  `TAURI_SIGNING_PRIVATE_KEY*`): installed apps would stop updating.

## Architecture rules

- Rust owns all data (SQLite, audio, keyring). The sidecar is stateless: every
  call carries what it needs.
- The model labels; code decides. Pattern states, priority, limits and the
  review schedule live in `src-tauri/src/memory/`, never in a prompt.
- Only `src/lib/ipc.ts` calls `invoke`/`listen`; `ipcMock.ts` mirrors every
  command. `shared/domain.ts` ⇄ `domain.rs` and `shared/protocol.ts` ⇄
  `agent/protocol.rs` change together; Rust wins a disagreement.
- Never touch claude.ai credentials or build an OAuth flow. Claude Code mode
  runs the user's own unmodified `claude`; the API key lives only in the OS
  keyring.

## Product rules

- The partner never corrects during a conversation.
- A report shows 1 focus + at most 2 minor corrections; the rest stays in memory.
- "Mastered" is earned in spontaneous conversation, never by drills alone.
- Learner-facing explanations are in the learner's native language.
- Enjoyment first: when a screen feels heavy, collapse or cut, don't add.

## Code rules

- Tests first for logic; never finish with a failing or skipped test.
- Every feature, change or fix reaches what users already have on their
  machine: stored rows, prepared chapters, settings and files gain what it adds
  or corrects, by a migration or backfill with a test that starts from old rows.
  Say when it shows: at once, or after a background run.
- Tailwind utilities only; tokens in `src/styles/global.css` `@theme`, never a
  hex or arbitrary value in a component. UI strings go through i18n (en + es).
- Never disable a lint rule, add a suppression or loosen `.oxlintrc.jsonc`,
  `Cargo.toml` lints or `clippy.toml`. Restructure the code instead.
- Lossy numeric casts live only in `src-tauri/src/convert.rs`; `unsafe` only in
  `src-tauri/src/stt/engine.rs`, each block with `// SAFETY:`.
- Licence is AGPL-3.0: every new dependency must be compatible.
- The product spec is `docs/SPEC.md`.

## This file

Capped at 1000 tokens (`scripts/claude-md.test.ts`, enforced by hooks). Only
what code cannot tell you. To change it, rewrite the whole file with Write:
place the new rule in its section, merge overlaps, drop what became obvious.
Appending or partial edits are blocked.
