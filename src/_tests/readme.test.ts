import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import defaultConfig from '../resources/defaultConfig.json' with {
  type: 'json',
};
import schema from '../resources/schema.json' with { type: 'json' };
import { run } from '../validator';

const repoRoot = path.join(__dirname, '..', '..');
const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');

function getSection(title: string) {
  const [, section] = readme.split(`\n${title}\n`);
  return section.split(/\n#+ /)[0];
}

function getCodeBlocks(text: string, language: string) {
  const regExp = new RegExp(`\`\`\`${language}\n(.*?)\`\`\``, 'gs');
  return [...text.matchAll(regExp)].map((el) => el[1]);
}

const { fileRule, directoryRule, rules } = schema.definitions;
const commonRule = rules.items.oneOf.find((el) => 'title' in el);

describe('README:', () => {
  it('lists the same options as the CLI', () => {
    const { stdout } = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'src', 'index.ts'), '--help'],
      { encoding: 'utf8' },
    );
    const cliOptions = [...stdout.matchAll(/^ +(-\w, --\S+(?: <\w+>)?)/gm)];
    const readmeOptions = [
      ...getSection('### CLI Options').matchAll(/^\| `(-[^`]+)`/gm),
    ];

    expect(cliOptions.length).toBeGreaterThan(0);
    expect(readmeOptions.map((el) => el[1]).sort()).toEqual(
      cliOptions.map((el) => el[1]).sort(),
    );
  });

  it('shows the config created by --init', () => {
    const [example] = getCodeBlocks(getSection('## Configuration'), 'json');

    expect(JSON.parse(example)).toEqual(defaultConfig);
  });

  it.each([
    ['#### File', fileRule],
    ['#### Directory', directoryRule],
    ['#### Common', commonRule],
  ])('%s lists the fields of the schema', (title, rule) => {
    const fields = [
      ...getSection(title).matchAll(/^- `(\w+)` \((required|optional)/gm),
    ].map((el) => [el[1], el[2]]);

    expect(Object.fromEntries(fields)).toEqual(
      Object.fromEntries(
        Object.keys(rule?.properties ?? {}).map((el) => [
          el,
          rule?.required?.includes(el) ? 'required' : 'optional',
        ]),
      ),
    );
  });

  it('has valid config examples', () => {
    const configs = getCodeBlocks(readme, 'json').map((el) => {
      const example = JSON.parse(el);
      return example.type ? { rules: [example] } : { rules: [], ...example };
    });
    const ajv = new Ajv();

    expect(configs.length).toBeGreaterThan(0);
    configs.forEach((config) => {
      ajv.validate(schema, config);
      expect(ajv.errors).toBeNull();
    });
  });

  it('has name patterns that match', () => {
    const files: Record<string, string> = {
      'package.json': 'package.json',
      '[snake_case]': 'foo_bar',
      '[camelCase].js': 'fooBar.js',
      '.[UPPERCASE]': '.FOO_BAR',
      '.[dash-case].jpg': '.foo-bar.jpg',
      '*.png': 'logo.png',
      '*.test.*': 'index.test.js',
      '/^index\\.(js|ts)$/': 'index.ts',
    };
    const [example] = getCodeBlocks(getSection('### Name patterns'), 'jsonc');
    const names: string[] = example
      .trim()
      .split('\n')
      .map((el) => JSON.parse(el));

    // When adding a pattern to the README, add a file that matches it here
    expect(names).toEqual(Object.keys(files));
    names.forEach((name) => {
      expect(() => run([files[name]], [{ type: 'file', name }])).not.toThrow();
    });
  });
});
