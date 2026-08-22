export type EnvObject = Readonly<Record<string, string | undefined>>;

export type VarType = 'string' | 'number' | 'boolean' | 'url' | 'enum';

export interface StringVarRule {
  required?: boolean;
  type?: 'string';
  minLength?: number;
  maxLength?: number;
}

export interface NumberVarRule {
  required?: boolean;
  type: 'number';
  min?: number;
  max?: number;
}

export interface BooleanVarRule {
  required?: boolean;
  type: 'boolean';
}

export interface UrlVarRule {
  required?: boolean;
  type: 'url';
}

export interface EnumVarRule {
  required?: boolean;
  type: 'enum';
  values: readonly string[];
}

export type VarRule =
  | StringVarRule
  | NumberVarRule
  | BooleanVarRule
  | UrlVarRule
  | EnumVarRule;

export type Contract = Record<string, VarRule>;

export type ErrorCode =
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

export interface ValidationError {
  key: string;
  code: ErrorCode;
  message: string;
  expected?: string;
}

export interface ValidationSummary {
  total: number;
  passed: number;
  failed: number;
}

export interface ValidationResult {
  valid: boolean;
  summary: ValidationSummary;
  errors: ValidationError[];
}
