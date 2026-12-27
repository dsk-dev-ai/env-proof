import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateEnv } from '../../src/index.ts';
import type {
  Contract,
  EnvObject,
  ValidationError,
  ValidationResult,
} from '../../src/engine/types.ts';

function errorFor(result: ValidationResult, key: string): ValidationError {
  const found = result.errors.find((entry) => entry.key === key);
  assert.ok(found, `expected an error for ${key}, got ${JSON.stringify(result.errors)}`);
  return found;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

describe('required', () => {
  it('passes when a required variable is present', () => {
    const result = validateEnv({ API_KEY: { required: true, type: 'string' } }, { API_KEY: 'x'.repeat(25) });
    assert.equal(result.valid, true);
    assert.deepEqual(result.summary, { total: 1, passed: 1, failed: 0 });
    assert.deepEqual(result.errors, []);
  });

  it('reports MISSING_REQUIRED when a required variable is absent', () => {
    const result = validateEnv({ API_KEY: { required: true } }, {});
    assert.equal(result.valid, false);
    const failure = errorFor(result, 'API_KEY');
    assert.equal(failure.code, 'MISSING_REQUIRED');
    assert.equal(failure.message, 'Required environment variable is missing.');
    assert.equal('expected' in failure, false);
    assert.deepEqual(result.summary, { total: 1, passed: 0, failed: 1 });
  });

  it('treats required:false like an omitted required flag', () => {
    const explicit = validateEnv({ DEBUG: { required: false } }, {});
    const omitted = validateEnv({ DEBUG: {} }, {});
    assert.equal(explicit.valid, true);
    assert.equal(omitted.valid, true);
    assert.deepEqual(explicit, omitted);
  });
});

describe('optional variables', () => {
  it('absent optional variables pass and are still counted', () => {
    const result = validateEnv(
      {
        PRESENT: { type: 'number' },
        ABSENT: { type: 'url' },
      },
      { PRESENT: '8080' },
    );
    assert.equal(result.valid, true);
    assert.deepEqual(result.summary, { total: 2, passed: 2, failed: 0 });
    assert.deepEqual(result.errors, []);
  });

  it('validates optional variables when present', () => {
    const result = validateEnv({ PORT: { type: 'number' } }, { PORT: 'abc' });
    assert.equal(result.valid, false);
    assert.equal(errorFor(result, 'PORT').code, 'NOT_A_NUMBER');
  });
});

describe('empty values', () => {
  it('reports EMPTY_VALUE for a set-but-empty number', () => {
    const result = validateEnv({ PORT: { type: 'number' } }, { PORT: '' });
    assert.equal(errorFor(result, 'PORT').code, 'EMPTY_VALUE');
    assert.equal('expected' in errorFor(result, 'PORT'), false);
  });

  it('prefers EMPTY_VALUE over MISSING even for required variables', () => {
    const result = validateEnv({ PORT: { required: true, type: 'number' } }, { PORT: '' });
    assert.equal(errorFor(result, 'PORT').code, 'EMPTY_VALUE');
  });

  it('prefers EMPTY_VALUE over constraint errors', () => {
    const result = validateEnv({ TOKEN: { minLength: 20 } }, { TOKEN: '' });
    assert.equal(errorFor(result, 'TOKEN').code, 'EMPTY_VALUE');
  });

  it('allows an empty string for unconstrained string rules', () => {
    const result = validateEnv({ NAME: { type: 'string' } }, { NAME: '' });
    assert.equal(result.valid, true);
    assert.deepEqual(result.summary, { total: 1, passed: 1, failed: 0 });
  });

  it('rejects an empty string for constrained string rules', () => {
    const result = validateEnv({ NAME: { maxLength: 10 } }, { NAME: '' });
    assert.equal(errorFor(result, 'NAME').code, 'EMPTY_VALUE');
  });
});

describe('evaluation order', () => {
  it('missing beats everything else', () => {
    const result = validateEnv(
      { VAR: { required: true, type: 'number', min: 100 } },
      {},
    );
    assert.equal(result.errors.length, 1);
    assert.equal(errorFor(result, 'VAR').code, 'MISSING_REQUIRED');
  });

  it('EMPTY_VALUE beats type errors', () => {
    const result = validateEnv({ PORT: { type: 'number' } }, { PORT: '' });
    assert.equal(result.errors.length, 1);
    assert.equal(errorFor(result, 'PORT').code, 'EMPTY_VALUE');
  });

  it('type errors beat constraint errors', () => {
    const result = validateEnv(
      { PORT: { type: 'number', min: 1000 } },
      { PORT: 'abc' },
    );
    assert.equal(result.errors.length, 1);
    assert.equal(errorFor(result, 'PORT').code, 'NOT_A_NUMBER');
  });

  it('evaluates all variables instead of stopping at the first failure', () => {
    const contract: Contract = {
      ALPHA: { required: true },
      BETA: { type: 'boolean' },
      GAMMA: { type: 'url' },
      DELTA: { minLength: 5 },
      EPSILON: { type: 'enum', values: ['dev'] },
      ZETA: { type: 'string' },
    };
    const env: EnvObject = {
      ALPHA: 'ok',
      BETA: 'maybe',
      GAMMA: 'nope',
      DELTA: 'ab',
      EPSILON: 'staging',
      ZETA: 'fine',
    };
    const result = validateEnv(contract, env);

    assert.equal(result.valid, false);
    assert.deepEqual(result.summary, { total: 6, passed: 2, failed: 4 });
    assert.equal(result.errors.length, 4);
    assert.equal(errorFor(result, 'BETA').code, 'NOT_A_BOOLEAN');
    assert.equal(errorFor(result, 'GAMMA').code, 'NOT_AN_URL');
    assert.equal(errorFor(result, 'DELTA').code, 'TOO_SHORT');
    assert.equal(errorFor(result, 'EPSILON').code, 'NOT_IN_ENUM');
  });

  it('preserves contract insertion order in errors', () => {
    const result = validateEnv(
      {
        ZULU: { required: true },
        ALPHA: { required: true },
        MIKE: { required: true },
      },
      {},
    );
    assert.deepEqual(
      result.errors.map((entry) => entry.key),
      ['ZULU', 'ALPHA', 'MIKE'],
    );
  });
});

describe('summary accounting', () => {
  it('counts every contract key exactly once', () => {
    const result = validateEnv(
      {
        ONE: { required: true },
        TWO: { type: 'number' },
        THREE: { type: 'boolean' },
      },
      { ONE: 'yes', TWO: '-3.5e2', THREE: 'FALSE' },
    );
    assert.equal(result.valid, true);
    assert.deepEqual(result.summary, { total: 3, passed: 3, failed: 0 });
    assert.deepEqual(result.errors, []);
  });

  it('ignores environment keys that are not in the contract', () => {
    const result = validateEnv({ KNOWN: { type: 'string' } }, { KNOWN: 'v', EXTRA_NOISE: 'shh' });
    assert.equal(result.valid, true);
    assert.deepEqual(result.summary, { total: 1, passed: 1, failed: 0 });
  });

  it('handles an empty contract as valid with zero totals', () => {
    const result = validateEnv({}, {});
    assert.equal(result.valid, true);
    assert.deepEqual(result.summary, { total: 0, passed: 0, failed: 0 });
    assert.deepEqual(result.errors, []);
  });
});

describe('error codes and messages end to end', () => {
  const scenarios: Array<{
    name: string;
    rule: Contract[string];
    value?: string;
    code: ValidationError['code'];
    message: string;
    expected?: string;
  }> = [
    {
      name: 'MISSING_REQUIRED',
      rule: { required: true },
      code: 'MISSING_REQUIRED',
      message: 'Required environment variable is missing.',
    },
    {
      name: 'EMPTY_VALUE',
      rule: { type: 'boolean' },
      value: '',
      code: 'EMPTY_VALUE',
      message: 'Environment variable is set but empty.',
    },
    {
      name: 'NOT_A_NUMBER',
      rule: { type: 'number' },
      value: '12px',
      code: 'NOT_A_NUMBER',
      message: 'Environment variable must be a number.',
      expected: 'a finite number',
    },
    {
      name: 'NOT_A_BOOLEAN',
      rule: { type: 'boolean' },
      value: 'maybe',
      code: 'NOT_A_BOOLEAN',
      message: 'Environment variable must be a boolean.',
      expected: 'true / false / 1 / 0',
    },
    {
      name: 'NOT_AN_URL',
      rule: { type: 'url' },
      value: 'example.com',
      code: 'NOT_AN_URL',
      message: 'Environment variable must be a valid URL.',
      expected: 'a valid URL',
    },
    {
      name: 'NOT_IN_ENUM',
      rule: { type: 'enum', values: ['development', 'test', 'production'] },
      value: 'prodution',
      code: 'NOT_IN_ENUM',
      message: 'Environment variable must be one of the allowed values.',
      expected: 'development, test, production',
    },
    {
      name: 'TOO_SHORT',
      rule: { minLength: 20 },
      value: 'too-short',
      code: 'TOO_SHORT',
      message: 'Environment variable is too short.',
      expected: 'minimum length: 20',
    },
    {
      name: 'TOO_LONG',
      rule: { maxLength: 8 },
      value: 'way-too-long-value',
      code: 'TOO_LONG',
      message: 'Environment variable is too long.',
      expected: 'maximum length: 8',
    },
    {
      name: 'BELOW_MIN',
      rule: { type: 'number', min: 1024 },
      value: '80',
      code: 'BELOW_MIN',
      message: 'Environment variable is below the minimum.',
      expected: 'minimum: 1024',
    },
    {
      name: 'ABOVE_MAX',
      rule: { type: 'number', max: 65535 },
      value: '70000',
      code: 'ABOVE_MAX',
      message: 'Environment variable is above the maximum.',
      expected: 'maximum: 65535',
    },
  ];

  for (const scenario of scenarios) {
    it(`produces exact output for ${scenario.name}`, () => {
      const env: EnvObject = scenario.value === undefined ? {} : { KEY: scenario.value };
      const result = validateEnv({ KEY: scenario.rule }, env);
      assert.equal(result.valid, false, `${scenario.name} must be invalid`);
      const failure = errorFor(result, 'KEY');
      assert.equal(failure.code, scenario.code);
      assert.equal(failure.message, scenario.message);
      if (scenario.expected === undefined) {
        assert.equal('expected' in failure, false);
      } else {
        assert.equal(failure.expected, scenario.expected);
      }
    });
  }
});

describe('purity', () => {
  const contract: Contract = {
    TOKEN: { required: true, minLength: 10 },
    PORT: { type: 'number', min: 1, max: 65535 },
    MODE: { type: 'enum', values: ['dev', 'prod'] },
  };

  it('does not mutate a frozen contract or a frozen environment', () => {
    const frozenResult = validateEnv(deepFreeze(structuredClone(contract)), deepFreeze({
      TOKEN: 'short',
      PORT: '99999',
      MODE: 'qa',
    }));
    assert.equal(frozenResult.valid, false);
    assert.equal(frozenResult.errors.length, 3);
  });

  it('returns results independent of input object identity', () => {
    const env: EnvObject = { TOKEN: 'long-enough-token', PORT: '8080', MODE: 'dev' };
    const first = validateEnv(contract, env);
    const second = validateEnv(structuredClone(contract), { ...env });
    assert.deepEqual(first, second);
  });

  it('never mutates process.env when an explicit env is supplied', () => {
    const before = { ...process.env };
    validateEnv(contract, { TOKEN: 'x'.repeat(30), PORT: 'abc', MODE: 'dev' });
    assert.deepEqual({ ...process.env }, before);
  });

  it('writes nothing to the console under any outcome', () => {
    const calls: unknown[][] = [];
    const originals = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
      debug: console.debug,
    };
    const spy = (...args: unknown[]) => {
      calls.push(args);
    };
    Object.assign(console, originals, { log: spy, info: spy, warn: spy, error: spy, debug: spy });
    try {
      validateEnv(contract, { TOKEN: 'x'.repeat(30), PORT: '8080', MODE: 'dev' });
      validateEnv(contract, {});
      validateEnv({}, {});
    } finally {
      Object.assign(console, originals);
    }
    assert.deepEqual(calls, []);
  });
});

describe('environment source selection', () => {
  const PROBE = 'ENV_PROOF_SNAPSHOT_PROBE';
  const saved = process.env[PROBE];

  it('uses process.env contents at call time when env is omitted', () => {
    try {
      process.env[PROBE] = 'live-value';
      const present = validateEnv({ [PROBE]: { required: true, type: 'string' } });
      assert.equal(present.valid, true);

      delete process.env[PROBE];
      const absent = validateEnv({ [PROBE]: { required: true, type: 'string' } });
      assert.equal(absent.valid, false);
      assert.equal(errorFor(absent, PROBE).code, 'MISSING_REQUIRED');
    } finally {
      if (saved === undefined) {
        delete process.env[PROBE];
      } else {
        process.env[PROBE] = saved;
      }
    }
  });

  it('uses only the supplied env object, ignoring process.env noise', () => {
    try {
      process.env[PROBE] = 'from-real-env';
      const withoutIt = validateEnv({ [PROBE]: { required: true } }, { UNRELATED: '1' });
      assert.equal(withoutIt.valid, false);
      assert.equal(errorFor(withoutIt, PROBE).code, 'MISSING_REQUIRED');

      delete process.env[PROBE];
      const withExplicit = validateEnv({ [PROBE]: { required: true } }, { [PROBE]: 'explicit' });
      assert.equal(withExplicit.valid, true);
    } finally {
      if (saved === undefined) {
        delete process.env[PROBE];
      } else {
        process.env[PROBE] = saved;
      }
    }
  });
});

describe('value semantics', () => {
  it('does not trim values before validation', () => {
    const result = validateEnv(
      {
        PADDED_PORT: { type: 'number' },
        PADDED_BOOL: { type: 'boolean' },
        PADDED_ENUM: { type: 'enum', values: ['dev'] },
        PADDED_STR: { minLength: 6 },
      },
      {
        PADDED_PORT: ' 8080',
        PADDED_BOOL: 'true ',
        PADDED_ENUM: ' dev',
        PADDED_STR: '  ab  ',
      },
    );
    assert.deepEqual(
      result.errors.map((entry) => entry.code),
      ['NOT_A_NUMBER', 'NOT_A_BOOLEAN', 'NOT_IN_ENUM'],
    );
    assert.equal(result.valid, false);
    assert.deepEqual(result.summary, { total: 4, passed: 1, failed: 3 });
  });

  it('keeps whitespace-only strings distinct from empty strings', () => {
    const result = validateEnv({ NAME: { type: 'string' } }, { NAME: '   ' });
    assert.equal(result.valid, true);
  });
});
