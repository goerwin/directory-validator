#! /usr/bin/env node

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { program as commanderProgram, InvalidArgumentError } from 'commander';
import * as errors from './errors.ts';
import * as program from './program.ts';
import { bold, red, underline } from './utils.ts';

const initConfigFilename = '.directoryvalidator.json';

function getDefaultConfigFilePath(dirPath: string) {
  let absDirPath = path.resolve(dirPath);
  const homeDirPath = os.homedir();

  while (true) {
    const configPath = path.join(absDirPath, initConfigFilename);
    if (fs.existsSync(configPath)) {
      return configPath;
    }
    const parentDirPath = path.dirname(absDirPath);
    if (absDirPath === homeDirPath || absDirPath === parentDirPath) {
      break;
    }
    absDirPath = parentDirPath;
  }

  throw new Error('configuration file was not provided/found');
}

/** An empty value is most likely an unset variable, e.g. -c "$CONFIG" */
function parseNonEmpty(value: string) {
  if (!value) {
    throw new InvalidArgumentError('It is empty.');
  }
  return value;
}

commanderProgram.version(
  JSON.parse(
    fs.readFileSync(path.join(import.meta.dirname, '../package.json'), 'utf8'),
  ).version,
);

commanderProgram
  .arguments('[dirPath]')
  .option('-i, --init', 'Create a configuration file')
  .option('-p, --print', 'Print the directory structure validated')
  .option(
    '-f, --ignore-files <files>',
    'Ignore files (glob string) eg: -f "*.js"',
    parseNonEmpty,
  )
  .option(
    '-d, --ignore-dirs <dirs>',
    'Ignore directories (glob string) eg: -d "**/tests"',
    parseNonEmpty,
  )
  .option('-g, --gitignore', 'Respect .gitignore files')
  .option(
    '-c, --config-file <path>',
    'Path to the configuration file',
    parseNonEmpty,
  )
  .parse(process.argv);

const selectedOptions = commanderProgram.opts();

function init() {
  fs.copyFileSync(
    path.join(import.meta.dirname, './resources/defaultConfig.json'),
    path.join(process.cwd(), initConfigFilename),
  );
  console.log('\n\t', red(initConfigFilename), 'created', '\n');
}

function validate(dirPath: string) {
  if (!fs.statSync(dirPath, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`${dirPath} is not a directory`);
  }

  const configPath =
    (selectedOptions.configFile as string) || getDefaultConfigFilePath(dirPath);

  const results = program.run(dirPath, configPath, {
    ignoreDirsGlob: selectedOptions.ignoreDirs,
    ignoreFilesGlob: selectedOptions.ignoreFiles,
    useGitIgnore: selectedOptions.gitignore,
    print: selectedOptions.print,
  });

  console.log('Directory successfully validated!');

  if (results.asciiTree) {
    console.log('\n', results.asciiTree);
  }
}

if (!selectedOptions.init && !commanderProgram.args[0]) {
  console.error("error: missing argument 'dirPath'\n");
  commanderProgram.help({ error: true });
} else {
  try {
    if (selectedOptions.init) {
      init();
    } else {
      validate(path.resolve(commanderProgram.args[0]));
    }
  } catch (err) {
    const dash = bold('-');
    const errorTitle = `\n\t${underline(red('Error:'))}`;

    if (err instanceof errors.JsonParseError) {
      console.error(errorTitle, red('at config file:'), err.filePath);
      console.error('\t', dash, 'Could not parse/read the file');
      console.error('\t', dash, err.message);
    } else if (err instanceof errors.ConfigJsonValidateError) {
      console.error(errorTitle, red('at config file:'), err.filePath);
      err.messages.forEach((el) => {
        console.error('\t', dash, `${red(el[0])}:`, el[1]);
      });
    } else if (err instanceof errors.ValidatorRuleError) {
      console.error(errorTitle);
      const parentPath = err.paths.join(path.sep);
      const rule = JSON.stringify(err.rule);
      console.error(
        '\t',
        dash,
        'Rule',
        red(rule),
        'did not passed at:',
        red(parentPath),
        red(`(${err.rulePath})`),
      );
    } else if (err instanceof errors.ValidatorInvalidPathError) {
      console.error(errorTitle);
      console.error('\t', dash, red(err.path), 'was not validated');
    } else if (errors.isError(err)) {
      console.error(errorTitle);
      console.error('\t', dash, red(err.message));
    } else {
      console.error('Unknown error');
    }

    process.exit(1);
  }
}
