import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateEnv } from '../../src/index.ts';
import type { Contract, EnvObject, ValidationResult } from '../../src/engine/types.ts';

const STRING_SECRET = 'S3cr3t#Value-DO_NOT_LEAK-9f2cXy';
const NUMERIC_SECRET = '-987654.321e10';
const HUGE_SECRET = STRING_SECRET.repeat(500);

const FORBIDDEN_FRAGMENTS = [
  'S3cr3t',
  'DO_NOT_LEAK',
  '9f2cXy',
  '-987654.321e10',
  HUGE_SECRET,
];

function collectStrings(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') {
    out.push(node);
  } else if (Array.isArray(node)) {
    for (const child of node) {
      collectStrings(child, out);
    }
  } else if (node !== null && typeof node === 'object') {
    for (const child of Object.values(node)) {
      collectStrings(child, out);
    }
  }
  return out;
}

function auditResult(result: ValidationResult): void {
  const serialized = JSON.stringify(result);
  const strings = collectStrings(result);

  for (const fragment of FORBIDDEN_FRAGMENTS) {
    assert.equal(
      serialized.includes(fragment),
      false,
      'a secret-looking value leaked into the JSON output',
    );
    for (const text of strings) {
      assert.equal(text.includes(fragment), false, 'a secret-looking value leaked into a result field');
    }
  }

  for (const error of result.errors) {
    assert.ok(
      Object.keys(error).every((key) => ['key', 'code', 'message', 'expected'].includes(key)),
      'result errors must only contain the specified fields',
    );
  }
}

function runScenario(contract: Contract, env: EnvObject): ValidationResult {
  let captured: ValidationResult | undefined;
  let thrown: unknown;
  try {
    captured = validateEnv(contract, env);
  } catch (error) {
    thrown = error;
  }
  assert.equal(thrown, undefined, 'validation of well-formed contracts must not throw');
  assert.ok(captured);
  return captured;
}

describe('secret-leak audit', () => {
  it('MISSING_REQUIRED never references any value', () => {
    auditResult(runScenario({ SECRET_KEY: { required: true } }, {}));
  });

  it('EMPTY_VALUE never references the key value', () => {
    auditResult(runScenario({ SECRET_KEY: { type: 'number' } }, { SECRET_KEY: '' }));
  });

  it('NOT_A_NUMBER never reveals the offending value', () => {
    auditResult(runScenario({ SECRET_KEY: { type: 'number' } }, { SECRET_KEY: STRING_SECRET }));
  });

  it('NOT_A_BOOLEAN never reveals the offending value', () => {
    auditResult(runScenario({ SECRET_KEY: { type: 'boolean' } }, { SECRET_KEY: STRING_SECRET }));
  });

  it('NOT_AN_URL never reveals the offending value', () => {
    auditResult(runScenario({ SECRET_KEY: { type: 'url' } }, { SECRET_KEY: STRING_SECRET }));
  });

  it('NOT_IN_ENUM never reveals the offending value', () => {
    auditResult(
      runScenario(
        { SECRET_KEY: { type: 'enum', values: ['dev', 'prod'] } },
        { SECRET_KEY: STRING_SECRET },
      ),
    );
  });

  it('TOO_SHORT never reveals the offending value', () => {
    auditResult(
      runScenario({ SECRET_KEY: { minLength: 200 } }, { SECRET_KEY: STRING_SECRET }),
    );
  });

  it('TOO_LONG never reveals the offending value', () => {
    auditResult(runScenario({ SECRET_KEY: { maxLength: 10 } }, { SECRET_KEY: HUGE_SECRET }));
  });

  it('BELOW_MIN never reveals the offending numeric value', () => {
    auditResult(
      runScenario({ SECRET_KEY: { type: 'number', min: 0 } }, { SECRET_KEY: NUMERIC_SECRET }),
    );
  });

  it('ABOVE_MAX never reveals the offending numeric value', () => {
    auditResult(
      runScenario({ SECRET_KEY: { type: 'number', max: -1e13 } }, { SECRET_KEY: NUMERIC_SECRET }),
    );
  });

  it('mixed failures across many variables leak nothing at once', () => {
    const result = runScenario(
      {
        A_TOKEN: { required: true },
        B_PORT: { type: 'number' },
        C_FLAG: { type: 'boolean' },
        D_SITE: { type: 'url' },
        E_MODE: { type: 'enum', values: ['dev', 'prod'] },
        F_KEY: { minLength: 100 },
        G_NAME: { maxLength: 4 },
        H_LEVEL: { type: 'number', min: 0 },
        I_QUOTA: { type: 'number', max: 100 },
      },
      {
        B_PORT: STRING_SECRET,
        C_FLAG: STRING_SECRET,
        D_SITE: STRING_SECRET,
        E_MODE: STRING_SECRET,
        F_KEY: STRING_SECRET,
        G_NAME: HUGE_SECRET,
        H_LEVEL: NUMERIC_SECRET,
        I_QUOTA: NUMERIC_SECRET,
      },
    );
    assert.equal(result.valid, false);
    assert.equal(result.errors.length, 8);
    auditResult(result);
  });
});
