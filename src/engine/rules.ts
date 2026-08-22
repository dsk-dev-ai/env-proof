import type {
  ErrorCode,
  NumberVarRule,
  StringVarRule,
  VarRule,
  VarType,
} from './types.ts';

const NUMBER_PATTERN = /^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/;
const BOOLEAN_VALUES: ReadonlySet<string> = new Set(['true', 'false', '1', '0']);

export const MESSAGES: Readonly<Record<ErrorCode, string>> = {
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
};

export interface RuleError {
  code: ErrorCode;
  message: string;
  expected?: string;
}

function ruleError(code: ErrorCode, expected?: string): RuleError {
  if (expected === undefined) {
    return { code, message: MESSAGES[code] };
  }
  return { code, message: MESSAGES[code], expected };
}

export function resolveType(rule: VarRule): VarType {
  return rule.type ?? 'string';
}

export function parseNumber(value: string): number | undefined {
  if (!NUMBER_PATTERN.test(value)) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function missingRequiredError(): RuleError {
  return ruleError('MISSING_REQUIRED');
}

export function emptyValueError(rule: VarRule): RuleError | null {
  if (
    (rule.type === undefined || rule.type === 'string') &&
    rule.minLength === undefined &&
    rule.maxLength === undefined
  ) {
    return null;
  }
  return ruleError('EMPTY_VALUE');
}

export function typeError(value: string, rule: VarRule): RuleError | null {
  switch (rule.type) {
    case undefined:
    case 'string':
      return null;
    case 'number':
      return parseNumber(value) === undefined
        ? ruleError('NOT_A_NUMBER', 'a finite number')
        : null;
    case 'boolean':
      return BOOLEAN_VALUES.has(value.toLowerCase())
        ? null
        : ruleError('NOT_A_BOOLEAN', 'true / false / 1 / 0');
    case 'url':
      try {
        new URL(value);
        return null;
      } catch {
        return ruleError('NOT_AN_URL', 'a valid URL');
      }
    case 'enum':
      return rule.values.includes(value)
        ? null
        : ruleError('NOT_IN_ENUM', rule.values.join(', '));
  }
  return null;
}

export function constraintError(value: string, rule: VarRule): RuleError | null {
  if (rule.type === undefined || rule.type === 'string') {
    if (rule.minLength !== undefined && value.length < rule.minLength) {
      return ruleError('TOO_SHORT', `minimum length: ${rule.minLength}`);
    }
    if (rule.maxLength !== undefined && value.length > rule.maxLength) {
      return ruleError('TOO_LONG', `maximum length: ${rule.maxLength}`);
    }
    return null;
  }
  if (rule.type === 'number') {
    const parsed = parseNumber(value);
    if (parsed === undefined) {
      return null;
    }
    if (rule.min !== undefined && parsed < rule.min) {
      return ruleError('BELOW_MIN', `minimum: ${rule.min}`);
    }
    if (rule.max !== undefined && parsed > rule.max) {
      return ruleError('ABOVE_MAX', `maximum: ${rule.max}`);
    }
  }
  return null;
}
