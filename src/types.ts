/** Key in `commonRules` of a resolved rule. Symbols are skipped by JSON.stringify */
export const commonKey = Symbol('commonKey');

export interface FileRule {
  [commonKey]?: string;
  type: 'file';
  name: string | RegExp;
  extension?: string | RegExp;
  isOptional?: boolean;
}

export interface DirectoryRule {
  [commonKey]?: string;
  type: 'directory';
  name: string | RegExp;
  isOptional?: boolean;
  isRecursive?: boolean;
  rules?: Rules;
}

export interface CommonRule {
  type: 'common';
  key: string;
  isOptional?: boolean;
}

export type Rule = FileRule | DirectoryRule | CommonRule;
export type Rules = Rule[];

export interface Config {
  ignoreFiles?: string[];
  ignoreDirs?: string[];
  useGitIgnore?: boolean;
  commonRules?: Record<string, FileRule | DirectoryRule>;
  rules: Rules;
}
