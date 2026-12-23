import * as path from 'node:path';
import * as errors from './errors.ts';
import type * as types from './types.ts';
import { camelCase, kebabCase, snakeCase, upperCase } from './utils.ts';

function getCorrectStringRegexp(name: string | RegExp) {
  if (typeof name === 'string') {
    if (name[0] === '/' && name[name.length - 1] === '/' && name.length > 0) {
      return RegExp(name.substring(1, name.length - 1));
    }
  }

  return name;
}

function getMultimatchName(nameRule: string) {
  const specialNames: types.SpecialName[] = [
    '[camelCase]',
    '[UPPERCASE]',
    '[dash-case]',
    '[snake_case]',
    '*',
  ];

  return specialNames.reduce(
    (result, el) => {
      if (result) {
        return result;
      }

      const ruleSegments = nameRule.split(el);
      if (ruleSegments.length === 2) {
        return {
          type: el,
          leftSide: ruleSegments[0],
          rightSide: ruleSegments[1],
        };
      }

      return result;
    },
    undefined as
      | {
          type: types.SpecialName;
          leftSide: string;
          rightSide: string;
        }
      | undefined,
  );
}

function isInDir(
  dirSegments: string[],
  paths: (string | RegExp)[],
  isRecursive: boolean,
) {
  const parentPaths = paths.slice(1);

  if (isRecursive) {
    if (parentPaths.length > dirSegments.length) {
      return false;
    }
  } else {
    if (parentPaths.length !== dirSegments.length) {
      return false;
    }
  }

  return parentPaths.every((el, i) => isNameValid(el, dirSegments[i]));
}

function getDirFiles(
  files: types.ValidatableFile[],
  paths: (string | RegExp)[],
  isRecursive = false,
) {
  return files.filter((el) =>
    isInDir(el.path.split(path.sep).slice(0, -1), paths, isRecursive),
  );
}

function isNameValid(nameRule: string | RegExp, name: string) {
  if (nameRule instanceof RegExp) {
    return nameRule.test(name);
  }

  const multimatchname = getMultimatchName(nameRule);
  if (multimatchname) {
    const { type, leftSide, rightSide } = multimatchname;
    const rightSideIndexOf = name.lastIndexOf(rightSide);

    if (name.indexOf(leftSide) !== 0) {
      return false;
    }
    if (rightSideIndexOf + rightSide.length !== name.length) {
      return false;
    }

    const filenameToValidate = name.substring(
      leftSide.length,
      rightSideIndexOf,
    );
    if (filenameToValidate.length === 0 && type !== '*') {
      return false;
    }

    switch (type) {
      case '[camelCase]':
        return camelCase(filenameToValidate) === filenameToValidate;
      case '[UPPERCASE]':
        return upperCase(filenameToValidate) === filenameToValidate;
      case '[dash-case]':
        return kebabCase(filenameToValidate) === filenameToValidate;
      case '[snake_case]':
        return snakeCase(filenameToValidate) === filenameToValidate;
      case '*':
        return true;
      default:
        return false;
    }
  }

  return nameRule === name;
}

function isFileExtValid(fileExtRule: string | RegExp, ext: string) {
  if (fileExtRule instanceof RegExp) {
    return fileExtRule.test(ext);
  }
  return fileExtRule === ext;
}

function getValidatableFiles(files: string[]): types.ValidatableFile[] {
  return files.map((el) => ({
    path: path.normalize(el),
    isGood: false,
    isValidated: false,
  }));
}

function getRulePath(ruleIndices: number[]) {
  return ruleIndices.map((el) => `rules[${el}]`).join('.');
}

function getRuleError(
  rule: types.FileRule | types.DirectoryRule,
  paths: (string | RegExp)[],
  ruleIndices: number[],
) {
  const commonKey = (rule as { __commonKey?: string }).__commonKey;
  return new errors.ValidatorRuleError(
    rule,
    paths,
    getRulePath(ruleIndices),
    commonKey,
  );
}

function validatePath(element: { path: string; isGood: boolean }) {
  if (!element.isGood) {
    throw new errors.ValidatorInvalidPathError(element.path);
  }
}

export function run(
  files: string[],
  mainRules: types.Rules,
  emptyDirs: string[] = [],
) {
  if (mainRules.length === 0) {
    return;
  }

  const newFiles = getValidatableFiles(files);
  const newEmptyDirs = emptyDirs.map((el) => ({
    path: path.normalize(el),
    isGood: false,
  }));

  function validateRules(
    rules: types.Rules = [],
    paths: (string | RegExp)[] = ['.'],
    ruleIndices: number[] = [],
  ) {
    if (rules.length === 0) {
      return;
    }

    rules.forEach((rule, index) => {
      if (rule.type === 'common') {
        return;
      }

      validateRule(rule, paths, [...ruleIndices, index]);
    });
  }

  function validateRule(
    rule: types.FileRule | types.DirectoryRule,
    paths: (string | RegExp)[],
    ruleIndices: number[],
  ) {
    rule.name = getCorrectStringRegexp(rule.name);

    if (rule.type === 'file') {
      const dirFiles = getDirFiles(newFiles, paths);
      const isRootWithoutFiles = newFiles.length === 0 && paths.length === 1;

      // IF more than one file matches the rule then it passes
      const fileRulePassed = dirFiles.reduce((result, file) => {
        const { base, name, ext } = path.parse(file.path);
        let isFileValid: boolean;

        if (!rule.extension) {
          isFileValid = isNameValid(rule.name, base);
        } else {
          isFileValid =
            isNameValid(rule.name, name) &&
            isFileExtValid(
              getCorrectStringRegexp(rule.extension),
              ext.substring(1),
            );
        }

        file.isValidated = file.isValidated || isFileValid;
        return result || isFileValid;
      }, isRootWithoutFiles);

      if (!fileRulePassed && !rule.isOptional) {
        throw getRuleError(rule, paths, ruleIndices);
      }

      // Mark as good all files that were validated
      dirFiles
        .filter((el) => el.isValidated)
        .forEach((el) => {
          el.isGood = true;
        });

      newFiles.forEach((el) => {
        el.isValidated = false;
      });

      return;
    }

    // Directory Rule

    const dirPaths = [...paths, rule.name];
    const rules = rule.rules || [];
    const canBeEmpty = rules.every((el) => el.isOptional);
    const dirFiles = getDirFiles(newFiles, dirPaths, true);
    const isDirItself = (el: { path: string }) =>
      el.path.split(path.sep).length === paths.length;
    const dirEmptyDirs = newEmptyDirs.filter(
      (el) =>
        isInDir(el.path.split(path.sep), dirPaths, true) &&
        (canBeEmpty || !isDirItself(el)),
    );

    // If no rules for this dir, it should validate all of its contents
    if (rules.length === 0) {
      dirFiles.forEach((el) => {
        el.isGood = true;
      });
    }
    dirEmptyDirs.forEach((el) => {
      if (rules.length === 0 || isDirItself(el)) {
        el.isGood = true;
      }
    });

    // Dir does not exist
    if (dirFiles.length === 0 && dirEmptyDirs.length === 0) {
      if (rule.isOptional) {
        return;
      }
      throw getRuleError(rule, paths, ruleIndices);
    }

    if (rule.name instanceof RegExp || getMultimatchName(rule.name)) {
      // Only look for the nextDirName (no recursively) to form the new path.
      // So it case we have a file 'a/b/c/d.js', we only iterate on [...paths, 'a']
      const nextDirNames = new Set(
        [...dirFiles, ...dirEmptyDirs].map(
          (el) => el.path.split(path.sep)[paths.length - 1],
        ),
      );
      nextDirNames.forEach((nextDirName) => {
        validateRules(rules, [...paths, nextDirName], ruleIndices);
      });

      return;
    }

    if (rule.isRecursive) {
      // We force rule to optional so we avoid recursively looking for
      // this rule. (It's only needed the first time)
      rule.isOptional = true;

      validateRule(rule, [...paths, rule.name], ruleIndices);
      validateRules(rule.rules, [...paths, rule.name], ruleIndices);
      return;
    }

    validateRules(rule.rules, [...paths, rule.name], ruleIndices);
  }

  validateRules(mainRules);

  newFiles.forEach(validatePath);
  newEmptyDirs.forEach(validatePath);
}
