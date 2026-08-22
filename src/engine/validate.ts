import type {
  Contract,
  EnvObject,
  VarRule,
  ValidationError,
  ValidationResult,
} from './types.ts';
import {
  constraintError,
  emptyValueError,
  missingRequiredError,
  typeError,
  type RuleError,
} from './rules.ts';

function snapshotProcessEnv(): EnvObject {
  return { ...process.env };
}

function evaluateVariable(key: string, rule: VarRule, env: EnvObject): RuleError | undefined {
  const value = env[key];
  if (value === undefined) {
    return rule.required === true ? missingRequiredError() : undefined;
  }
  if (value === '') {
    return emptyValueError(rule) ?? undefined;
  }
  return typeError(value, rule) ?? constraintError(value, rule) ?? undefined;
}

function toValidationError(key: string, failure: RuleError): ValidationError {
  if (failure.expected === undefined) {
    return { key, code: failure.code, message: failure.message };
  }
  return { key, code: failure.code, message: failure.message, expected: failure.expected };
}

export function validateEnv(
  contract: Contract,
  env: EnvObject = snapshotProcessEnv(),
): ValidationResult {
  const errors: ValidationError[] = [];
  let passed = 0;

  for (const key of Object.keys(contract)) {
    const rule = contract[key];
    if (rule === undefined) {
      continue;
    }
    const failure = evaluateVariable(key, rule, env);
    if (failure === undefined) {
      passed += 1;
    } else {
      errors.push(toValidationError(key, failure));
    }
  }

  const total = Object.keys(contract).length;
  const failed = total - passed;

  return {
    valid: failed === 0,
    summary: { total, passed, failed },
    errors,
  };
}
