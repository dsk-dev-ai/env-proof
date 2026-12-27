# env-proof — Master Plan

> **Prove your environment before you run.**
> Validate your app's environment against a typed contract — fail fast in local dev and CI, never leak secrets.

---

## 1. Identity

| Item | Decision | Notes |
|---|---|---|
| Package name | **`env-proof`** | Free on npm (verified 2026-08-22). Backups: `env-gate`, `verifyenv`. |
| GitHub repo | rename `dsk-dev-ai/env-contract` → `dsk-dev-ai/env-proof` | GitHub redirects old URLs automatically after rename. |
| CLI command | `env-proof` | Usage: `npx env-proof` |
| Tagline | *Prove your environment before you run.* | |
| License | **MIT** | Replaces ISC from `npm init`. |
| Module system | **ESM-only** (`"type": "module"`) | Compiled `dist/` ships JS. Modern, simpler; standard for new libs. |
| Language | TypeScript, compiled with `tsc`, **strict mode** | Users get `.d.ts` types; runtime is plain JS. |
| Runtime deps | **Zero. Forever.** | Enforced by a CI check (`npx depcheck` or custom script). |
| Engines | `node >=20` | Full features need `>=22.18` (see §4 Native TS). |
| Positioning | Not dotenv. Not a config framework. | One job: verify environment satisfies contract. |

### Why this name works
- Descriptive: it *proves* the env is valid before anything runs.
- Reads perfectly as a command: `npx env-proof`.
- Short, memorable, available, no namespace collisions.

---

## 2. Problem & Value (unchanged from vision)

Apps crash at runtime — or worse, misbehave in production — because of **configuration errors**, not logic errors:
missing variables, wrong types (`PORT=abc`), invalid enum values (`NODE_ENV=prodution`).

`env-proof` checks the real environment against a declared **contract** and reports **all problems at once**, before startup:

```text
Contract (what my app requires)  +  Actual environment
        ↓
     env-proof
        ↓
  ✓ PASS → start app / continue CI
  ✗ FAIL → every problem listed, secrets never shown, exit 1
```

### Differentiation (why stars will come)
| Existing tools | Gap we fill |
|---|---|
| envalid / t3-env / zod-env | Code-first schemas tied into your source. We are a **standalone contract file** usable without touching app code. |
| dotenv / dotenv-safe | They *load* `.env`; they don't deeply *validate* against typed rules. |
| convict | Heavy config framework. We are small, focused, zero-dep. |

Our unique edges:
1. **Standalone contract file** — diffable, reviewable, shareable across services.
2. **Native TypeScript contracts with zero tooling** — Node ≥22.18 runs `.ts` contracts natively; no ts-node, no compiler, no deps.
3. **CI-first design** — reliable exit codes, stable JSON output, secret-safe logging.
4. **Zero runtime dependencies** — auditable in seconds, installs instantly.

---

## 3. Architecture

Principle: **the validation engine is pure and independent of CLI, filesystem, and `process.env`.**

```text
src/
├── index.ts            # public API: validateEnv, types, error codes
├── cli.ts              # bin entry: arg parsing, dispatch, exit codes
├── engine/
│   ├── types.ts        # Contract, VarRule, ValidationResult, ErrorCode
│   ├── rules.ts        # pure per-rule validators (type, min/max, ...)
│   └── validate.ts     # validateEnv(contract, env) → ValidationResult
├── contract/
│   ├── discover.ts     # find contract file (cwd convention / --contract)
│   ├── load.ts         # import .ts/.mjs/.js/.json → plain object
│   └── check.ts        # validate the contract's own shape (→ exit 2 cases)
├── output/
│   ├── style.ts        # zero-dep ANSI color helpers (TTY-aware)
│   ├── human.ts        # terminal report (✓/✗ lines, summary)
│   └── json.ts         # machine report (--json)
└── bin.js              # shebang shim → dist/cli.js

test/
├── unit/               # engine + contract-check (pure, fast)
├── integration/        # spawn CLI via child_process, assert stdout + exit code
└── fixtures/           # sample contracts, sample envs
```

Dependency flow (one direction only):

```text
cli.ts ──▶ contract/* ──▶ engine/* ◀── index.ts (public API)
  │                                          ▲
  └────────▶ output/*                        │
                 └──────── consumes ValidationResult ──────┘
```

Key rules:
- `validateEnv()` does not read `process.env` when an environment object is supplied; when omitted, it takes a snapshot of `process.env` at call time. Trivially testable, embeddable anywhere.
- Output modules consume only `ValidationResult` — new formats later cost nothing.
- All error messages are generated from **error codes**, never raw values.

---

## 4. Native-TS strategy (zero-dep differentiator)

| User's Node version | `.ts` contract | `.mjs`/`.js`/`.json` contract |
|---|---|---|
| ≥ 22.18 / ≥ 23.6 | ✅ native type stripping | ✅ |
| 20.x – 22.17 | ❌ clear message: upgrade or use `env.contract.json` | ✅ |

Detection at load time (capability probe), never a hard engines failure — JSON contracts keep older runtimes fully supported.

---

## 5. Phases

Each phase ends with all its exit criteria met and committed. No feature of a later phase may leak in early.

### Phase 0 — Foundation & Naming *(complete)*
- [x] Name locked (`env-proof`), availability verified on npm
- [x] PLAN.md (this file)
- [x] SPEC.md (exact V1 specification — single source of truth)
- [x] Rename GitHub repo → `env-proof`
- [x] Rewrite `package.json`: name `env-proof`, `"type": "module"`, license MIT, description, keywords, `engines`, `bin`, `files`, `exports`
- [x] LICENSE (MIT), `.gitignore`, README placeholder with one-liner
- [x] Initial commit

**Exit criteria:** repo metadata matches SPEC; first green commit pushed.

### Phase 1 — Engine core *(complete)*
- [x] `engine/types.ts` — full type definitions per SPEC §3–§5
- [x] `engine/rules.ts` + `engine/validate.ts` — required, string, number, boolean, url, enum, minLength/maxLength, min/max
- [x] Error-code taxonomy implemented exactly per SPEC §6
- [x] Unit tests: every rule × pass/fail/boundary cases (empty string, negative numbers, boolean variants, malformed URL…)

**Exit criteria:** `node --test` green; 100 % rule coverage incl. edge cases.

### Phase 2 — Contract layer
- [ ] `contract/discover.ts` — cwd convention (`env.contract.{ts,mjs,js,json}`, first match wins) + `--contract <path>` override
- [ ] `contract/load.ts` — capability probe, import/parse, clear errors
- [ ] `contract/check.ts` — contract self-validation (unknown keys, bad rule shapes) → exit-2 diagnostics
- [ ] Fixture-based tests for all four file formats + all error paths

**Exit criteria:** any malformed contract produces a precise exit-2 message naming file, key, and problem.

### Phase 3 — CLI
- [ ] Zero-dep arg parser: `--json`, `--contract <path>`, `--help`, `--version` (+ unknown-flag rejection)
- [ ] `output/human.ts` — TTY-aware colors, ✓/✗ report per SPEC §8
- [ ] `output/json.ts` — stable schema per SPEC §9
- [ ] Exit codes 0 / 1 / 2 per SPEC §10
- [ ] Integration tests: spawn real process, assert stdout/stderr + exit codes

**Exit criteria:** every SPEC example reproduces byte-for-byte in tests.

### Phase 4 — Hardening
- [ ] `tsc --strict` build to `dist/`, `exports` map, `files` whitelist, packed-size budget ≤ 50 kB
- [ ] ESLint (flat config) + format script
- [ ] GitHub Actions: lint + test + build on Node 20/22/24 matrix
- [ ] Dependency-count guard (CI fails if any runtime dep appears)

**Exit criteria:** CI green on all versions; `npm pack` ≤ 50 kB; zero runtime deps asserted.

### Phase 5 — OSS kit & documentation
- [ ] Final README: hero GIF/asciinema demo, 10-second quickstart, comparison table, FAQ, security section
- [ ] CONTRIBUTING.md, SECURITY.md, CHANGELOG.md, CODE_OF_CONDUCT.md
- [ ] Issue templates (bug/feature), PR template, labels (`good first issue`, `help wanted`, …)
- [ ] `npm publish --provenance` dry-run verified

**Exit criteria:** a stranger can go README → running in under 60 seconds; publish dry-run clean.

### Phase 6 — Launch
- [ ] `npm publish` (v1.0.0, provenance enabled)
- [ ] **Show HN** ("Show HN: Env-proof – prove your environment before you run") — Tue/Wed, 08:00 CET
- [ ] Reddit r/node, r/javascript, r/webdev (story-led, not ad-led)
- [ ] dev.to launch article cross-posted to Medium/Hashnode (canonical link back)
- [ ] Newsletter submissions: JavaScript Weekly, Node Weekly (CooperPress), console.dev, Bytes
- [ ] X/LinkedIn thread with terminal GIF
- [ ] Answer relevant Stack Overflow questions genuinely, linking where appropriate
- [ ] PR to awesome-nodejs / awesome-dotenv lists once traction exists

**Exit criteria:** published, announced, issues enabled, response within 24 h during launch week.

### Post-V1 roadmap (strictly after launch feedback)
1. `.env.example` sync check → `env-proof --from .env.example`
2. `diff` subcommand (example vs actual, show extras)
3. Per-environment contracts (`--environment production`)
4. Official GitHub Action → marketplace listing (biggest second-wave star driver)
5. Docker image for non-Node pipelines
6. Monorepo support (per-app contracts)

---

## 6. Star strategy — how we reach 100+

Stars follow this exact chain; every link must exist:

```text
Real problem → 10-second README comprehension → instant npx value
→ visible quality (tests/CI/zero-dep badge) → share → ⭐
```

1. **README is the product.** Hero demo GIF above the fold, quickstart in ≤ 10 lines, comparison table, "Why not X?" honesty section.
2. **Launch timing:** mid-week mornings EU/US; HN title states the problem first.
3. **Newsletters** (JS Weekly / Node Weekly) reward zero-dep + CI-tool angle — submit with a working demo link.
4. **GitHub Action marketplace** listing puts us in front of CI users searching "environment validation".
5. **SEO phrases** targeted in README/repo topics: `validate environment variables node`, `env checker ci`, `dotenv alternative validator`.
6. **Responsiveness**: every issue/PR answered within 24 h during launch month; `good first issues` seeded immediately.
7. **Honesty as marketing**: README explicitly lists what env-proof does NOT do (no secret management, not dotenv) — engineers trust and star tools that respect their scope.

---

## 7. Quality gates (permanent)

- Zero runtime dependencies — enforced in CI.
- Every error message reviewed against secret-leak checklist before release.
- Public API (`validateEnv`, result shape, error codes, JSON schema) frozen at v1.0.0; additions only, breaking changes require major bump.
- All SPEC examples kept executable as integration tests so docs can never rot silently.
