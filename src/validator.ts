import * as path from 'node:path';
import * as errors from './errors.ts';
import type * as types from './types.ts';

const tokenPatterns: Record<string, string> = {
  '[camelCase]': '[a-z0-9]+(?:[A-Z][a-z0-9]+)*[A-Z]?',
  '[UPPERCASE]': '[A-Z0-9]+(?:[ _][A-Z0-9]+)*',
  '[dash-case]': '[a-z0-9]+(?:-[a-z0-9]+)*',
  '[snake_case]': '[a-z0-9]+(?:_[a-z0-9]+)*',
  '*': '.*',
};
const reTokens = new RegExp(
  `(${Object.keys(tokenPatterns).map(RegExp.escape).join('|')})`,
);
const nameRegExps = new Map<string, RegExp>();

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

function getNameRegExp(name: string | RegExp) {
  if (name instanceof RegExp) {
    return name;
  }

  let regExp = nameRegExps.get(name);
  if (!regExp) {
    if (name.length > 1 && name.startsWith('/') && name.endsWith('/')) {
      regExp = new RegExp(name.slice(1, -1));
    } else {
      // The odd segments are the tokens
      const pattern = name
        .split(reTokens)
        .map((el, i) => (i % 2 ? tokenPatterns[el] : RegExp.escape(el)))
        .join('');
      regExp = new RegExp(`^${pattern}$`, 's');
    }
    nameRegExps.set(name, regExp);
  }
  return regExp;
}

function isFileValid(rule: types.FileRule, file: ValidatableFile) {
  if (!rule.extension) {
    return getNameRegExp(rule.name).test(file.base);
  }

  return (
    getNameRegExp(rule.name).test(file.name) &&
    getNameRegExp(rule.extension).test(file.ext)
  );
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
    const matchedFiles = dir.files.filter((el) => isFileValid(rule, el));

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
    const nameRegExp = getNameRegExp(rule.name);
    const sameNameDirs = [...dir.dirs.values()].filter((el) =>
      nameRegExp.test(el.name),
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
