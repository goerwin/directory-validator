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

type ValidatableFile = {
  path: string;
  base: string;
  name: string;
  /** Without the dot */
  ext: string;
  isGood: boolean;
};

type ValidatableDir = {
  path: string;
  name: string;
  files: ValidatableFile[];
  dirs: Map<string, ValidatableDir>;
  isEmpty: boolean;
  /** Has files or empty dirs at any level, without counting ignored ones */
  hasContent: boolean;
  isGood: boolean;
};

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

function getNameMatcher(rawNameRule: string | RegExp) {
  const nameRule = getCorrectStringRegexp(rawNameRule);
  if (nameRule instanceof RegExp) {
    return (name: string) => nameRule.test(name);
  }

  const multimatchname = getMultimatchName(nameRule);
  if (!multimatchname) {
    return (name: string) => name === nameRule;
  }

  const { type, leftSide, rightSide } = multimatchname;
  return (name: string) => {
    const rightSideIndex = name.length - rightSide.length;

    // Both sides must match without overlapping each other
    if (
      rightSideIndex < leftSide.length ||
      !name.startsWith(leftSide) ||
      !name.endsWith(rightSide)
    ) {
      return false;
    }

    const nameToValidate = name.slice(leftSide.length, rightSideIndex);
    if (nameToValidate.length === 0 && type !== '*') {
      return false;
    }

    switch (type) {
      case '[camelCase]':
        return camelCase(nameToValidate) === nameToValidate;
      case '[UPPERCASE]':
        return upperCase(nameToValidate) === nameToValidate;
      case '[dash-case]':
        return kebabCase(nameToValidate) === nameToValidate;
      case '[snake_case]':
        return snakeCase(nameToValidate) === nameToValidate;
      case '*':
        return true;
      default:
        return false;
    }
  };
}

function getFileMatcher(rule: types.FileRule) {
  const isNameValid = getNameMatcher(rule.name);
  if (!rule.extension) {
    return (file: ValidatableFile) => isNameValid(file.base);
  }

  const extension = getCorrectStringRegexp(rule.extension);
  return (file: ValidatableFile) =>
    isNameValid(file.name) &&
    (extension instanceof RegExp
      ? extension.test(file.ext)
      : extension === file.ext);
}

function createDir(dirPath: string, name: string): ValidatableDir {
  return {
    path: dirPath,
    name,
    files: [],
    dirs: new Map(),
    isEmpty: false,
    hasContent: false,
    isGood: false,
  };
}

/** Gets the dirs from the root to the given one, creating the missing ones */
function getDirChain(root: ValidatableDir, dirPath: string) {
  const chain = [root];
  if (dirPath === '.') {
    return chain;
  }

  dirPath.split(path.sep).forEach((name) => {
    const parent = chain[chain.length - 1];
    let dir = parent.dirs.get(name);
    if (!dir) {
      dir = createDir(path.join(parent.path, name), name);
      parent.dirs.set(name, dir);
    }
    chain.push(dir);
  });
  return chain;
}

function markAllAsGood(dir: ValidatableDir) {
  dir.isGood = true;
  dir.files.forEach((el) => {
    el.isGood = true;
  });
  dir.dirs.forEach(markAllAsGood);
}

function getRulePath(ruleIndices: number[]) {
  return ruleIndices.map((el) => `rules[${el}]`).join('.');
}

function getRuleError(
  rule: types.FileRule | types.DirectoryRule,
  paths: string[],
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

/**
 * @param emptyDirs dirs without contents, they must match a rule
 * @param dirs all the non ignored dirs. The ones that only have ignored
 * contents don't need to match a rule, but they satisfy a required one
 */
export function run(
  files: string[],
  mainRules: types.Rules,
  emptyDirs: string[] = [],
  dirs: string[] = [],
) {
  if (mainRules.length === 0) {
    return;
  }

  const root = createDir('.', '.');

  const newFiles = files.map((el) => {
    const filePath = path.normalize(el);
    const { base, name, ext, dir } = path.parse(filePath);
    const file = {
      path: filePath,
      base,
      name,
      ext: ext.slice(1),
      isGood: false,
    };
    const chain = getDirChain(root, dir || '.');
    chain[chain.length - 1].files.push(file);
    chain.forEach((parent) => {
      parent.hasContent = true;
    });
    return file;
  });

  const newEmptyDirs = emptyDirs.map((el) => {
    const chain = getDirChain(root, path.normalize(el));
    const emptyDir = chain[chain.length - 1];
    emptyDir.isEmpty = true;
    chain.slice(0, -1).forEach((parent) => {
      parent.hasContent = true;
    });
    return emptyDir;
  });

  dirs.forEach((el) => {
    getDirChain(root, path.normalize(el));
  });

  function validateRules(
    rules: types.Rules,
    dir: ValidatableDir,
    paths: string[],
    ruleIndices: number[],
  ) {
    rules.forEach((rule, index) => {
      if (rule.type === 'file') {
        validateFileRule(rule, dir, paths, [...ruleIndices, index]);
      } else if (rule.type === 'directory') {
        validateDirRule(rule, dir, paths, [...ruleIndices, index]);
      }
    });
  }

  function validateFileRule(
    rule: types.FileRule,
    dir: ValidatableDir,
    paths: string[],
    ruleIndices: number[],
  ) {
    // IF more than one file matches the rule then it passes
    const matchedFiles = dir.files.filter(getFileMatcher(rule));

    if (matchedFiles.length === 0 && !rule.isOptional) {
      throw getRuleError(rule, paths, ruleIndices);
    }

    matchedFiles.forEach((el) => {
      el.isGood = true;
    });
  }

  function validateDirRule(
    rule: types.DirectoryRule,
    dir: ValidatableDir,
    paths: string[],
    ruleIndices: number[],
    isOptional = rule.isOptional,
  ) {
    const rules = rule.rules || [];
    const canBeEmpty = rules.every((el) => el.isOptional);
    const isNameValid = getNameMatcher(rule.name);
    const sameNameDirs = [...dir.dirs.values()].filter((el) =>
      isNameValid(el.name),
    );
    let matchedDirs = sameNameDirs.filter(
      (el) => el.hasContent || (el.isEmpty && canBeEmpty),
    );

    // Dirs with only ignored contents are the last resort of a required rule
    if (matchedDirs.length === 0 && !isOptional) {
      matchedDirs = sameNameDirs.filter(
        (el) => !el.isEmpty && (el.dirs.size > 0 || canBeEmpty),
      );
    }

    // Dir does not exist
    if (matchedDirs.length === 0) {
      if (isOptional) {
        return;
      }
      throw getRuleError(rule, paths, ruleIndices);
    }

    matchedDirs.forEach((matchedDir) => {
      // If no rules for this dir, it should validate all of its contents
      if (rules.length === 0) {
        markAllAsGood(matchedDir);
        return;
      }

      const dirPaths = [...paths, matchedDir.name];
      matchedDir.isGood = true;

      if (rule.isRecursive) {
        // The nested dir is optional, it's only required the first time
        validateDirRule(rule, matchedDir, dirPaths, ruleIndices, true);
      }

      validateRules(rules, matchedDir, dirPaths, ruleIndices);
    });
  }

  validateRules(mainRules, root, ['.'], []);

  newFiles.forEach(validatePath);
  newEmptyDirs.forEach(validatePath);
}
