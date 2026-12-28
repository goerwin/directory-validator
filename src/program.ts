import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import * as errors from './errors.ts';
import schema from './resources/schema.json' with { type: 'json' };
import { generateAsciiTree, traverse } from './traverse.ts';
import * as types from './types.ts';
import * as validator from './validator.ts';

function markCommonKey(rule: types.Rule, key: string) {
  // Nested common rules are already marked with their own key
  if (rule.type === 'common' || rule[types.commonKey]) {
    return;
  }

  rule[types.commonKey] = key;

  if (rule.type === 'directory') {
    rule.rules?.forEach((el) => {
      markCommonKey(el, key);
    });
  }
}

function validateConfig(config: unknown, configPath: string) {
  // The schema is ours and it's checked in the tests, skipping it is faster
  const ajv = new Ajv({ meta: false, validateSchema: false });

  if (!ajv.validate(schema, config)) {
    throw new errors.ConfigJsonValidateError(
      (ajv.errors || []).map((el) => [
        `data${el.instancePath}`,
        el.message || '',
      ]),
      configPath,
    );
  }
}

/** Finds the invalid RegExps, even the ones that would never be used */
function getRegExpErrors(rule: types.Rule, rulePath: string): string[][] {
  if (rule.type === 'common') {
    return [];
  }

  const names =
    rule.type === 'file'
      ? { name: rule.name, extension: rule.extension }
      : { name: rule.name };
  const messages = Object.entries(names).flatMap(([key, value]) => {
    try {
      validator.getNameRegExp(value ?? '');
      return [];
    } catch (err) {
      return [[`${rulePath}/${key}`, (err as Error).message]];
    }
  });
  const nestedRules = (rule.type === 'directory' && rule.rules) || [];

  return [
    ...messages,
    ...nestedRules.flatMap((el, index) =>
      getRegExpErrors(el, `${rulePath}/rules/${index}`),
    ),
  ];
}

/** Replaces the common rules with the rules they reference */
function resolveRules(
  rules: types.Rules,
  commonRules: types.Config['commonRules'],
  configPath: string,
  parentKeys: string[] = [],
): types.Rules {
  return rules.map((rule) => {
    if (rule.type === 'file') {
      return rule;
    }

    if (rule.type === 'directory') {
      return {
        ...rule,
        rules: resolveRules(
          rule.rules || [],
          commonRules,
          configPath,
          parentKeys,
        ),
      };
    }

    const commonRule = commonRules?.[rule.key];
    if (!commonRule) {
      throw new errors.ConfigJsonValidateError(
        [['Common Rule Invalid', JSON.stringify(rule)]],
        configPath,
      );
    }

    const keys = [...parentKeys, rule.key];
    if (parentKeys.includes(rule.key)) {
      throw new errors.ConfigJsonValidateError(
        [['Common Rule Circular', keys.join(' -> ')]],
        configPath,
      );
    }

    const [resolvedRule] = resolveRules(
      [
        {
          ...structuredClone(commonRule),
          isOptional: commonRule.isOptional ?? !!rule.isOptional,
        },
      ],
      commonRules,
      configPath,
      keys,
    );
    markCommonKey(resolvedRule, rule.key);
    return resolvedRule;
  });
}

function getConfig(configPath: string): types.Config {
  let config: types.Config;

  try {
    config = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (err) {
    throw new errors.JsonParseError(err, configPath);
  }

  validateConfig(config, configPath);

  const commonRules = Object.entries(config.commonRules ?? {});
  const regExpErrors = [
    ...config.rules.flatMap((el, index) =>
      getRegExpErrors(el, `data/rules/${index}`),
    ),
    ...commonRules.flatMap(([key, el]) =>
      getRegExpErrors(el, `data/commonRules/${key}`),
    ),
  ];
  if (regExpErrors.length > 0) {
    throw new errors.ConfigJsonValidateError(regExpErrors, configPath);
  }

  // The unused common rules can have invalid references too
  resolveRules(
    commonRules.map(([key]) => ({ type: 'common', key })),
    config.commonRules,
    configPath,
  );

  return {
    ...config,
    rules: resolveRules(config.rules, config.commonRules, configPath),
  };
}

export function run(
  dirPath: string,
  configPath: string,
  options: {
    ignoreDirsGlob?: string;
    ignoreFilesGlob?: string;
    useGitIgnore?: boolean;
    print?: boolean;
  } = {},
) {
  const { ignoreFiles, ignoreDirs, rules, useGitIgnore } =
    getConfig(configPath);

  const { ignoreFilesGlob, ignoreDirsGlob } = options;
  const { files, dirs } = traverse(dirPath, {
    ignoreFiles: ignoreFilesGlob ? [ignoreFilesGlob] : ignoreFiles,
    ignoreDirs: ignoreDirsGlob ? [ignoreDirsGlob] : ignoreDirs,
    useGitIgnore: !!(options.useGitIgnore || useGitIgnore),
  });

  const validDirs = dirs.filter((el) => !el.isIgnored);

  validator.run(
    files.filter((el) => !el.isIgnored).map((el) => el.path),
    rules,
    validDirs.filter((el) => el.isEmpty).map((el) => el.path),
    validDirs.map((el) => el.path),
  );

  return {
    asciiTree: options.print
      ? generateAsciiTree(dirPath, [
          ...files,
          ...dirs.filter((el) => el.isIgnored || el.isEmpty),
        ])
      : null,
  };
}
