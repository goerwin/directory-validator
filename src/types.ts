export interface FileRule {
  type: 'file';
  name: string | RegExp;
  extension?: string | RegExp;
  isOptional?: boolean;
}

export interface DirectoryRule {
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
  rules: Rules;
}
