import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MESSAGES,
  constraintError,
  emptyValueError,
  missingRequiredError,
  parseNumber,
  resolveType,
  typeError,
} from '../../src/engine/rules.ts';
import type { VarRule } from '../../src/engine/types.ts';

describe('resolveType', () => {
  it('defaults an omitted type to string', () => {
    assert.equal(resolveType({}), 'string');
  });

  it('returns the declared type when present', () => {
    assert.equal(resolveType({ type: 'number' }), 'number');
    assert.equal(resolveType({ type: 'url' }), 'url');
  });
});

describe('parseNumber', () => {
  const valid = [
    '0',
    '7',
    '123',
    '+42',
    '-42',
    '3.14',
    '-0.25',
    '.5',
    '+.5',
    '-.5',
    '1e3',
    '1.5e-2',
    '1E+3',
    '-.5e10',
    '9007199254740993',
  ];

  for (const value of valid) {
    it(`accepts ${JSON.stringify(value)}`, () => {
      assert.notEqual(parseNumber(value), undefined);
    });
  }

  const invalid = [
    '',
    'abc',
    'NaN',
    'Infinity',
    '-Infinity',
    '.',
    '5.',
    '1e',
    '+',
    '-',
    '0x1F',
    '12 3',
    '1_000',
    '1.2.3',
    '\u0661\u0662',
    ' 1',
    '1 ',
    '1,5',
    '--1',
    '+-1',
    '1e999',
  ];

  for (const value of invalid) {
    it(`rejects ${JSON.stringify(value)}`, () => {
      assert.equal(parseNumber(value), undefined);
    });
  }
});

describe('boolean type check', () => {
  const rule: VarRule = { type: 'boolean' };

  const accepted = ['true', 'TRUE', 'True', 'tRuE', 'false', 'FALSE', 'FaLsE', '1', '0'];
  for (const value of accepted) {
    it(`accepts ${JSON.stringify(value)}`, () => {
      assert.equal(typeError(value, rule), null);
    });
  }

  const rejected = ['yes', 'no', 'on', 'off', '2', '01', 't', 'f', '', ' true', 'true ', 'T'];
  for (const value of rejected) {
    it(`rejects ${JSON.stringify(value)} as NOT_A_BOOLEAN`, () => {
      const failure = typeError(value, rule);
      assert.ok(failure);
      assert.equal(failure.code, 'NOT_A_BOOLEAN');
      assert.equal(failure.expected, 'true / false / 1 / 0');
    });
  }
});

describe('url type check', () => {
  const rule: VarRule = { type: 'url' };

  const accepted = [
    'https://example.com',
    'HTTP://EXAMPLE.COM',
    'http://example.com/path?query=1#hash',
    'mailto:user@example.com',
    'file:///tmp/x',
    'ftp://files.example.org',
    'http://[::1]:8080/p?q=1#f',
    'http://example.com/a b',
    'urn:isbn:0451450523',
  ];
  for (const value of accepted) {
    it(`accepts ${JSON.stringify(value)}`, () => {
      assert.equal(typeError(value, rule), null);
    });
  }

  const rejected = [
    '',
    'example.com',
    'not-a-url',
    'http://',
    '//protocol.relative/path',
    'http:// example.com',
  ];
  for (const value of rejected) {
    it(`rejects ${JSON.stringify(value)} as NOT_AN_URL`, () => {
      const failure = typeError(value, rule);
      assert.ok(failure);
      assert.equal(failure.code, 'NOT_AN_URL');
      assert.equal(failure.expected, 'a valid URL');
    });
  }
});

describe('enum type check', () => {
  const rule: VarRule = { type: 'enum', values: ['dev', 'prod'] };

  it('accepts an exact member', () => {
    assert.equal(typeError('dev', rule), null);
    assert.equal(typeError('prod', rule), null);
  });

  it('is case-sensitive', () => {
    for (const value of ['DEV', 'Dev', 'PROD', 'dEv']) {
      const failure = typeError(value, rule);
      assert.ok(failure);
      assert.equal(failure.code, 'NOT_IN_ENUM');
    }
  });

  it('reports the allowed list as expected', () => {
    const failure = typeError('staging', rule);
    assert.ok(failure);
    assert.equal(failure.code, 'NOT_IN_ENUM');
    assert.equal(failure.expected, 'dev, prod');
  });
});

describe('string type check', () => {
  it('passes any non-empty present value', () => {
    assert.equal(typeError('anything !@# \u00e4\u00f6\u00fc', {}), null);
    assert.equal(typeError('   ', {}), null);
  });
});

describe('number type check', () => {
  const rule: VarRule = { type: 'number' };

  it('rejects non-numbers as NOT_A_NUMBER', () => {
    const failure = typeError('abc', rule);
    assert.ok(failure);
    assert.equal(failure.code, 'NOT_A_NUMBER');
    assert.equal(failure.expected, 'a finite number');
  });
});

describe('string constraints', () => {
  it('accepts a value exactly at minLength (inclusive)', () => {
    assert.equal(constraintError('a'.repeat(20), { minLength: 20 }), null);
  });

  it('accepts a value exactly at maxLength (inclusive)', () => {
    assert.equal(constraintError('b'.repeat(100), { maxLength: 100 }), null);
  });

  it('accepts a value within both bounds', () => {
    assert.equal(
      constraintError('c'.repeat(50), { minLength: 20, maxLength: 100 }),
      null,
    );
  });

  it('reports TOO_SHORT with a safe expected description', () => {
    const failure = constraintError('short', { minLength: 20 });
    assert.ok(failure);
    assert.equal(failure.code, 'TOO_SHORT');
    assert.equal(failure.message, 'Environment variable is too short.');
    assert.equal(failure.expected, 'minimum length: 20');
  });

  it('reports TOO_LONG with a safe expected description', () => {
    const failure = constraintError('x'.repeat(101), { maxLength: 100 });
    assert.ok(failure);
    assert.equal(failure.code, 'TOO_LONG');
    assert.equal(failure.message, 'Environment variable is too long.');
    assert.equal(failure.expected, 'maximum length: 100');
  });

  it('counts length exactly without trimming', () => {
    const failure = constraintError('  ab  ', { minLength: 7 });
    assert.ok(failure);
    assert.equal(failure.code, 'TOO_SHORT');
  });

  it('prefers TOO_SHORT when both bounds are violated', () => {
    const failure = constraintError('ab', { minLength: 5, maxLength: 1 });
    assert.ok(failure);
    assert.equal(failure.code, 'TOO_SHORT');
  });
});

describe('number constraints', () => {
  it('accepts a value exactly at min (inclusive)', () => {
    assert.equal(constraintError('1', { type: 'number', min: 1 }), null);
  });

  it('accepts a value exactly at max (inclusive)', () => {
    assert.equal(constraintError('65535', { type: 'number', max: 65535 }), null);
  });

  it('compares parsed numeric values including exponent forms', () => {
    assert.equal(constraintError('1e2', { type: 'number', max: 100 }), null);
    const failure = constraintError('1.01e2', { type: 'number', max: 100 });
    assert.ok(failure);
    assert.equal(failure.code, 'ABOVE_MAX');
  });

  it('supports negative ranges inclusively', () => {
    const rule: VarRule = { type: 'number', min: -10, max: -1 };
    assert.equal(constraintError('-10', rule), null);
    assert.equal(constraintError('-1', rule), null);
    assert.equal(constraintError('-5', rule), null);

    const below = constraintError('-11', rule);
    assert.ok(below);
    assert.equal(below.code, 'BELOW_MIN');
    assert.equal(below.expected, 'minimum: -10');

    const justAboveMax = constraintError('-0.5', rule);
    assert.ok(justAboveMax);
    assert.equal(justAboveMax.code, 'ABOVE_MAX');

    const zero = constraintError('0', rule);
    assert.ok(zero);
    assert.equal(zero.code, 'ABOVE_MAX');
  });

  it('supports fractional bounds inclusively', () => {
    const rule: VarRule = { type: 'number', min: 0.5 };
    assert.equal(constraintError('.5', rule), null);
    const below = constraintError('.49', rule);
    assert.ok(below);
    assert.equal(below.code, 'BELOW_MIN');
  });

  it('reports BELOW_MIN with a safe expected description', () => {
    const failure = constraintError('0', { type: 'number', min: 1 });
    assert.ok(failure);
    assert.equal(failure.message, 'Environment variable is below the minimum.');
    assert.equal(failure.expected, 'minimum: 1');
  });

  it('reports ABOVE_MAX with a safe expected description', () => {
    const failure = constraintError('65536', { type: 'number', max: 65535 });
    assert.ok(failure);
    assert.equal(failure.message, 'Environment variable is above the maximum.');
    assert.equal(failure.expected, 'maximum: 65535');
  });
});

describe('empty value policy', () => {
  const cases: Array<[VarRule, boolean]> = [
    [{}, true],
    [{ required: true }, true],
    [{ type: 'string' }, true],
    [{ type: 'string', minLength: 5 }, false],
    [{ maxLength: 100 }, false],
    [{ type: 'number' }, false],
    [{ type: 'boolean' }, false],
    [{ type: 'url' }, false],
    [{ type: 'enum', values: ['x'] }, false],
  ];

  for (const [rule, allowed] of cases) {
    it(`${allowed ? 'allows' : 'rejects'} empty string for ${JSON.stringify(rule)}`, () => {
      const failure = emptyValueError(rule);
      if (allowed) {
        assert.equal(failure, null);
      } else {
        assert.ok(failure);
        assert.equal(failure.code, 'EMPTY_VALUE');
        assert.equal(failure.message, 'Environment variable is set but empty.');
        assert.equal(failure.expected, undefined);
      }
    });
  }
});

describe('message templates', () => {
  it('matches SPEC §6 exactly', () => {
    assert.deepEqual(MESSAGES, {
      MISSING_REQUIRED: 'Required environment variable is missing.',
      EMPTY_VALUE: 'Environment variable is set but empty.',
      NOT_A_NUMBER: 'Environment variable must be a number.',
      NOT_A_BOOLEAN: 'Environment variable must be a boolean.',
      NOT_AN_URL: 'Environment variable must be a valid URL.',
      NOT_IN_ENUM: 'Environment variable must be one of the allowed values.',
      TOO_SHORT: 'Environment variable is too short.',
      TOO_LONG: 'Environment variable is too long.',
      BELOW_MIN: 'Environment variable is below the minimum.',
      ABOVE_MAX: 'Environment variable is above the maximum.',
    });
  });

  it('emits MISSING_REQUIRED without an expected field', () => {
    const failure = missingRequiredError();
    assert.equal(failure.code, 'MISSING_REQUIRED');
    assert.equal(failure.message, 'Required environment variable is missing.');
    assert.equal('expected' in failure, false);
  });
});
