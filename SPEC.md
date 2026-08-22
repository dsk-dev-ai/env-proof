# env-proof — V1 Specification

This document is the **single source of truth** for V1. Implementation must match it exactly; changes require editing this file first.

---

## 1. Overview

`env-proof` validates an environment object against a declared contract.

```ts
const result = validateEnv(contract, process.env);
// { valid, summary, errors }
```

It ships as:
- a **library** (`import { validateEnv } from 'env-proof'`)
- a **CLI** (`npx env-proof`) with human/JSON output and exit codes 0/1/2

### Non-goals (V1)
No `.env` loading. No secret management or encryption. No config framework.
No schema transforms/coercion of `process.env`. No upward directory search. No plugins.

---

## 2. Contract file

### 2.1 Formats & discovery
When no `--contract <path>` is given, the CLI looks in the **current working directory only**, first match wins:

1. `env.contract.ts`
2. `env.contract.mjs`
3. `env.contract.js`
4. `env.contract.json`

Explicit `--contract ./path/to/file` overrides discovery (any of the four extensions).

### 2.2 Shape

```jsonc
{
  "<VAR_NAME>": {
    "required": true,          // optional boolean, default false
    "type": "string",          // optional; one of: string | number | boolean | url | enum  (default: string)
    // string constraints
    "minLength": 20,           // optional integer ≥ 0, type string only
    "maxLength": 100,          // optional integer ≥ 0, ≥ minLength, type string only
    // number constraints
    "min": 1,                  // optional finite number, type number only
    "max": 65535,              // optional finite number, ≥ min, type number only
    // enum constraint
    "values": ["dev", "prod"]  // required iff type=enum; non-empty array of unique strings
  }
}
```

Rules about the contract itself (violations are **tool errors → exit code 2**):
- Top level must be a plain object; keys must match `/^[A-Za-z_][A-Za-z0-9_]*$/`.
- Unknown rule keys rejected (typo protection).
- Constraint keys must match their `type` (`minLength` on a number is a contract error).
- Default export supported: `export default {...}` in TS/MJS files; named export `contract` also accepted. JSON files hold the plain object.

### 2.3 Canonical example

```ts
// env.contract.ts
export default {
  DATABASE_URL: { required: true, type: 'url' },
  PORT:         { required: true, type: 'number', min: 1, max: 65535 },
  NODE_ENV:     { required: true, type: 'enum', values: ['development', 'test', 'production'] },
  API_KEY:      { required: true, type: 'string', minLength: 20 },
  DEBUG:        { type: 'boolean' },
} as const;
```

---

## 3. Value semantics

Environment values are always strings (or absent). Validation uses values **exactly as provided — no trimming, no coercion**.

| Rule | Pass condition |
|---|---|
| `required` | Key exists in env |
| `type: 'string'` | Any present value passes (string is the native env type) |
| `type: 'number'` | Matches `/^[+-]?(\d+(\.\d+)?\|\.\d+)([eE][+-]?\d+)?$/` and parses to a finite number (rejects `''`, `'abc'`, `'NaN'`, `'Infinity'`, hex) |
| `type: 'boolean'` | Case-insensitive `true`, `false`, `1`, `0` |
| `type: 'url'` | Parses via WHATWG `new URL(value)` |
| `type: 'enum'` | Exact string match against `values` (case-sensitive) |
| `minLength` / `maxLength` | `value.length` within bounds, inclusive |
| `min` / `max` | numeric value within bounds, inclusive |

**Empty string:** `PORT=` counts as *present but invalid* → `EMPTY_VALUE` (not MISSING). For `type:'string'` without constraints, empty string passes (explicitly allowed).

---

## 4. Evaluation order

Per variable, evaluate in order and report **at most one error per variable** (the most fundamental failure):

```text
missing → EMPTY_VALUE → type error → constraint error
```

All variables are always evaluated — the report shows every failing variable at once.

Optional variables that are absent produce no output line by default (they pass trivially).

---

## 5. Result shape (public API — frozen)

```ts
interface ValidationResult {
  valid: boolean;
  summary: {
    total: number;    // variables checked (all contract keys)
    passed: number;
    failed: number;
  };
  errors: Array<{
    key: string;       // e.g. "API_KEY"
    code: ErrorCode;   // stable machine identifier, §6
    message: string;   // human text, never contains values
    expected?: string; // safe constraint description, e.g. "one of: development, test, production"
  }>;
}

type ErrorCode =
  | 'MISSING_REQUIRED'
  | 'EMPTY_VALUE'
  | 'NOT_A_NUMBER'
  | 'NOT_A_BOOLEAN'
  | 'NOT_AN_URL'
  | 'NOT_IN_ENUM'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'BELOW_MIN'
  | 'ABOVE_MAX';
```

Tool-level failures do **not** use this shape; they exit with code 2 (§10).

---

## 6. Error messages & security

Message templates (values never interpolated):

| Code | Message | `expected` example |
|---|---|---|
| MISSING_REQUIRED | Required environment variable is missing. | — |
| EMPTY_VALUE | Environment variable is set but empty. | — |
| NOT_A_NUMBER | Environment variable must be a number. | `"a finite number"` |
| NOT_A_BOOLEAN | Environment variable must be a boolean. | `"true / false / 1 / 0"` |
| NOT_AN_URL | Environment variable must be a valid URL. | `"a valid URL"` |
| NOT_IN_ENUM | Environment variable must be one of the allowed values. | `development, test, production` |
| TOO_SHORT | Environment variable is too short. | `minimum length: 20` |
| TOO_LONG | Environment variable is too long. | `maximum length: 100` |
| BELOW_MIN | Environment variable is below the minimum. | `minimum: 1` |
| ABOVE_MAX | Environment variable is above the maximum. | `maximum: 65535` |

Security rules (absolute):
- Never print, log, or include any environment **value** anywhere — stdout, stderr, JSON output, debug modes (there is no debug flag in V1).
- Enum mismatches reveal only the allowed list, never the offending value.
- The word list above is the complete set of user-facing validation texts for V1.

---

## 7. Programmatic API

```ts
import { validateEnv } from 'env-proof';

const result = validateEnv(contract, process.env);
if (!result.valid) process.exit(1);
```

- `validateEnv(contract, env?)` — when `env` is omitted, a snapshot of `process.env` is taken at call time; when supplied, that object is used exclusively.
- Pure function: no filesystem access, no output, no mutation of arguments. It does not read `process.env` when an environment object is supplied; only the optional default argument touches globals.
- Also exported: all TypeScript types and the `ErrorCode` union.
- Named export `contract` or default export both accepted when loading contract modules.

---

## 8. CLI — human output

Exact format (colors applied only to ✓/✗ glyphs and headers, TTY-gated):

```text
env-proof v1.0.0

Environment validation

✓ DATABASE_URL
✓ PORT
✓ NODE_ENV
✗ API_KEY
    Required environment variable is missing.

1 error(s), 3 passed

Environment does not satisfy contract.
```

Success case:

```text
env-proof v1.0.0

Environment validation

✓ DATABASE_URL
✓ PORT
✓ NODE_ENV
✓ API_KEY

4 passed

Environment satisfies contract.
```

Notes:
- Only contract variables appear; absent optional variables print nothing.
- Error details indented two spaces under the ✗ line, wrapped to terminal width (default 80 when not TTY).
- Colors disabled when: not a TTY, `NO_COLOR` set, or `--json`.

## 9. CLI — JSON output

`--json` prints exactly one JSON document, nothing else on stdout:

```json
{
  "schemaVersion": 1,
  "valid": false,
  "summary": { "total": 4, "passed": 3, "failed": 1 },
  "errors": [
    { "key": "API_KEY", "code": "MISSING_REQUIRED",
      "message": "Required environment variable is missing." }
  ]
}
```

`schemaVersion` lets consumers evolve safely. Diagnostics for tool errors (exit 2) also honor `--json`:

```json
{ "schemaVersion": 1, "fatal": { "code": "CONTRACT_NOT_FOUND", "message": "..." } }
```

---

## 10. Exit codes

| Code | Meaning | Cases |
|---|---|---|
| `0` | Valid | Contract found, loaded, environment satisfies it |
| `1` | Invalid | Environment violates the contract (result printed) |
| `2` | Tool error | Contract file not found · unreadable · parse/import failure · contract shape invalid · unknown flag · missing flag argument · TS contract requested on unsupported Node |

Exit 2 diagnostics go to **stderr** and name the file/key/problem precisely, e.g.:

```text
env-proof: contract error in env.contract.ts
  PORT.min: must be a finite number (got constraint of wrong type)
```

(Constraint *descriptions* may be echoed; they are developer-written metadata, not secrets.)

---

## 11. CLI reference

```text
Usage: env-proof [options]

Options:
  -c, --contract <path>   Path to contract file (default: discover env.contract.* in cwd)
  -j, --json              Output machine-readable JSON (schemaVersion 1)
  -h, --help              Show help
  -v, --version           Show version
```

Unknown flags or missing option arguments → exit 2 + usage hint on stderr.

---

## 12. Runtime support

- Engines: `node >= 20`.
- `.js/.mjs/.json` contracts: fully supported on Node ≥ 20.
- `.ts` contracts: require Node's native type stripping (≥ 22.18 / ≥ 23.6). On older runtimes → exit 2 with actionable message suggesting JSON contract or Node upgrade.
- CI-safe: no TTY assumptions, no interactive prompts, deterministic output ordering (contract key insertion order).

---

## 13. Packaging

- ESM-only: `"type": "module"`, compiled to `dist/`, types via `dist/index.d.ts`.
- `exports` map: `.` → `{ types, import }`; `bin`: `env-proof` → `./dist/bin.js`.
- `files`: `["dist"]` only. Packed size budget: **≤ 50 kB**.
- Zero runtime dependencies — CI-enforced.
- Publish: npm with `--provenance`, trusted publishing.

---

## 14. Testing requirements

| Layer | Tool | Must cover |
|---|---|---|
| Unit | `node --test` | Every rule × valid/invalid/boundary; result shape; message templates |
| Contract layer | `node --test` + fixtures | All four formats; discovery precedence; self-validation errors; TS capability probe |
| Integration | `node --test` spawning CLI | Exact stdout/stderr bytes for SPEC §8/§9 examples; all three exit codes; NO_COLOR/non-TTY behavior; unknown flags |
| Guard tests | CI script | Zero runtime deps; packed size ≤ 50 kB |

Coverage target: ≥ 90 % lines on `src/engine` and `src/contract`.

Every example in this SPEC (§2.3, §8, §9) exists as an executable test — docs cannot rot silently.

---

## 15. Acceptance checklist (V1 done = all boxes)

- [ ] §2–§7 engine + loader implemented to spec, unit tested
- [ ] §8–§11 CLI implemented, integration-tested byte-exact
- [ ] §10 exit codes verified end-to-end in CI shell test
- [ ] §6 secret-safety audit passed (grep suite asserts no value ever appears in output)
- [ ] §12 matrix green on Node 20 / 22 / 24 (CI)
- [ ] §13 packaging constraints met (size, deps, exports, provenance dry-run)
- [ ] README quickstart reproduces on a clean machine in ≤ 60 s
