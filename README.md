# env-proof

> **Prove your environment before you run.**
> Validate your app's environment against a typed contract — fail fast in local dev and CI, never leak secrets.

## Library API (Phase 1)

`env-proof` ships as a pure validation engine (CLI coming in future phases).

```ts
import { validateEnv } from 'env-proof';

// Validate with process.env snapshot at call time
const result = validateEnv(contract);
// { valid, summary, errors }

// Or supply your own environment object
const result = validateEnv(contract, myEnv);
// The supplied object is used exclusively — process.env is not read.
```

Supported contract rules (SPEC §2.2):

| Rule | Type | Constraints |
|------|------|-------------|
| `required` | boolean (default: `false`) | Key must exist in env |
| `type` | `'string' `' `'number'` `' `'url'` `' `'enum'` | default: `'string'` |
| `minLength` | number ≥ 0 | string only; inclusive |
| `maxLength` | number ≥ 0 | string only; inclusive |
| `min` | number | numeric only; inclusive |
| `max` | number | numeric only; inclusive |
| `values` | `[string, ...string[]]` | enum only; non-empty array |

```ts
validateEnv({
  DATABASE_URL: { required: true, type: 'url' },
  PORT:         { required: true, type: 'number', min: 1, max: 65535 },
  NODE_ENV:     { required: true, type: 'enum', values: ['development', 'test', 'production'] },
  API_KEY:      { required: true, type: 'string', minLength: 20 },
  DEBUG:        { type: 'boolean' },
}) as const;
```

### Validation result shape

```ts
{
  valid: boolean;
  summary: { total: number; passed: number; failed: number };
  errors: Array<{
    key: string;
    code: ErrorCode;
    message: string;
    expected?: string; // e.g. "a finite number", "development, test, production"
  }>;
}
```

### Error codes (SPEC §6)

| Code | Message | `expected` example |
|------|---------|--------------------|
| `MISSING_REQUIRED` | Required environment variable is missing. | — |
| `EMPTY_VALUE` | Environment variable is set but empty. | — |
| `NOT_A_NUMBER` | Environment variable must be a number. | `"a finite number"` |
| `NOT_A_BOOLEAN` | Environment variable must be a boolean. | `"true / false / 1 / 0"` |
| `NOT_AN_URL` | Environment variable must be a valid URL. | `"a valid URL"` |
| `NOT_IN_ENUM` | Environment variable must be one of the allowed values. | `development, test, production` |
| `TOO_SHORT` | Environment variable is too short. | `minimum length: 20` |
| `TOO_LONG` | Environment variable is too long. | `maximum length: 100` |
| `BELOW_MIN` | Environment variable is below the minimum. | `minimum: 1` |
| `ABOVE_MAX` | Environment variable is above the maximum. | `maximum: 65535` |

### Key behaviors (SPEC §3–§6)

- **Evaluation order**: `missing → EMPTY_VALUE → type error → constraint error`; **at most one error per variable**
- **All variables are always evaluated** — the report shows every failing variable at once
- **Empty string**: `PORT=` is *present but invalid* → `EMPTY_VALUE`. For `type:'string'` with **no** constraints, empty string passes explicitly
- **Value semantics**: no trimming, no coercion. Values are strings or absent
- **Never expose environment values**: messages and `expected` fields contain only safe descriptions, never the actual value
- **Omitted `env`**: defaults to a snapshot of `process.env` taken at call time; supplied `env` takes exclusivity
- **Purity**: engine never reads `process.env` when an environment object is supplied; never mutates inputs; never prints/logs

## CLI (coming in future phases)

- `npx env-proof` — human‑readable output with ✓/✗ glyphs
- `npx env-proof --json` — stable JSON output (schemaVersion 1)
- Exit codes: `0` valid, `1` invalid, `2` tool error
- Config flags: `--contract <path>`, `-j/--json`, `-h/--help`

## What it is NOT

- Not dotenv — it does not load `.env` files.
- Not a config framework — one job only: verify the environment satisfies the contract.
- No secret management, no coercion — values are checked exactly as provided.

## Quickstart

```bash
# using the library API via npx (CLI preview)
npx env-proof

# or import directly
# npm i env-proof
# import { validateEnv } from 'env-proof'
# const result = validateEnv(contract, myEnv)
```

MIT © 2026 dsk-dev-ai