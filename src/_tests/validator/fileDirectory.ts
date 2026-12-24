import { describe, expect, it } from 'vitest';
import type { DirectoryRule, Rules } from '../../types';
import { run } from '../../validator';

export function runFileDirectoryTests() {
  describe('Files/Directories:', () => {
    it('should validate basic directories/files mixed', () => {
      const files = [
        './package.json',
        './.gitignore',
        './src/nice file.js',
        './src/blue.conf',
      ];

      const configObject: Rules = [
        { name: '.gitignore', type: 'file' },
        { name: 'package.json', type: 'file' },
        {
          name: 'src',
          type: 'directory',
          rules: [
            { name: 'nice file.js', type: 'file' },
            { name: 'blue.conf', type: 'file' },
          ],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should validate a complex tree with no recursion', () => {
      const files = [
        './src/nice file.js',
        './src/blue.conf',
        './src/dir2/index.js',
        './src/dir2/dir2-1/index.js',
        './src/dir2/dir2-2/index.js',
        './src/dir3/index.js',
        './src/dir4/index.js',
      ];

      const configObject: Rules = [
        {
          name: 'src',
          type: 'directory',
          rules: [
            { name: 'nice file.js', type: 'file' },
            { name: 'blue.conf', type: 'file' },
            {
              name: 'dir2',
              type: 'directory',
              rules: [
                { name: 'index.js', type: 'file' },
                {
                  name: 'dir2-1',
                  type: 'directory',
                  rules: [{ name: 'index.js', type: 'file' }],
                },
                {
                  name: 'dir2-2',
                  type: 'directory',
                  rules: [{ name: 'index.js', type: 'file' }],
                },
              ],
            },
            {
              name: 'dir3',
              type: 'directory',
              rules: [{ name: 'index.js', type: 'file' }],
            },
            {
              name: 'dir4',
              type: 'directory',
              rules: [{ name: 'index.js', type: 'file' }],
            },
          ],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should validate a simple tree with recursion', () => {
      const files = [
        './src/index.js',
        './src/src/index.js',
        './src/src/src/index.js',
        './src/src/src/src/index.js',
      ];

      const configObject: Rules = [
        {
          name: 'src',
          type: 'directory',
          isRecursive: true,
          rules: [{ name: 'index.js', type: 'file' }],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should not throw because recursive rule is optional', () => {
      const files = ['./package.json'];

      const configObject: Rules = [
        { name: 'package.json', type: 'file' },
        {
          name: 'src',
          type: 'directory',
          isRecursive: true,
          isOptional: true,
          rules: [{ name: 'index.js', type: 'file' }],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it(`should throw in a simple tree with
        recursion and optional because recursive folder not found`, () => {
      const files = ['./package.json', './.gitignore'];

      const configObject: Rules = [
        { name: '.gitignore', type: 'file' },
        { name: 'package.json', type: 'file' },
        {
          name: 'src',
          type: 'directory',
          isRecursive: true,
          rules: [{ name: 'index.js', type: 'file' }],
        },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${JSON.stringify(configObject[2])}, deep: 1, rule did not passed at: ., rulePath: rules[2]`,
      );
    });

    it('should throw a simple tree with recursion because random file', () => {
      const files = [
        'src/index.js',
        'src/src/index.js',
        'src/src/src/index.js',
        'src/src/src/index2.js',
        'src/src/src/src/index.js',
      ];

      const configObject: Rules = [
        {
          name: 'src',
          type: 'directory',
          isRecursive: true,
          rules: [{ name: 'index.js', type: 'file' }],
        },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${files[3]}, was not validated`,
      );
    });

    it(`should throw when files with same name in same level but
        different directories and one dir does not allow them`, () => {
      const files = [
        './src/nice file.js',
        './src/blue.conf',
        './src/dir2/index.js',
        './src/dir2/dir2-1/index.js',
        'src/dir2/dir2-2/index.js',
        './src/dir2/dir2-2/index2.js',
        './src/dir3/index.js',
        './src/dir4/index.js',
      ];

      const configObject: Rules = [
        {
          name: 'src',
          type: 'directory',
          rules: [
            { name: 'nice file.js', type: 'file' },
            { name: 'blue.conf', type: 'file' },
            {
              name: 'dir2',
              type: 'directory',
              rules: [
                { name: 'index.js', type: 'file' },
                {
                  name: 'dir2-1',
                  type: 'directory',
                  rules: [{ name: 'index.js', type: 'file' }],
                },
                {
                  name: 'dir2-2',
                  type: 'directory',
                  rules: [{ name: 'index2.js', type: 'file' }],
                },
              ],
            },
            {
              name: 'dir3',
              type: 'directory',
              rules: [{ name: 'index.js', type: 'file' }],
            },
            {
              name: 'dir4',
              type: 'directory',
              rules: [{ name: 'index.js', type: 'file' }],
            },
          ],
        },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${files[4]}, was not validated`,
      );
    });

    describe.each<[string, string[], string[]]>([
      [
        '[camelCase]',
        ['foo', 'fooBar', 'foo1Bar', '1st', 'aB'],
        ['Foo', 'fooBAR', 'foo-bar', 'foo_bar', 'foo bar', 'caf\u00e9'],
      ],
      [
        '[UPPERCASE]',
        ['FOO', 'FOO1', '1FOO', 'FOO_BAR', 'CODE_OF_CONDUCT', 'FOO BAR'],
        ['foo', 'Foo', 'FOO-BAR', '_FOO', 'FOO_', 'FOO__BAR'],
      ],
      [
        '[dash-case]',
        ['foo', 'foo-bar', 'foo-1-bar', '1st'],
        ['Foo', 'fooBar', 'foo_bar', '-foo', 'foo-', 'foo--bar'],
      ],
      [
        '[snake_case]',
        ['foo', 'foo_bar', 'foo_1_bar', '1st'],
        ['Foo', 'fooBar', 'foo-bar', '_foo', 'foo_', 'foo__bar'],
      ],
    ])('%s:', (token, validNames, invalidNames) => {
      const runNames = (name: string) => {
        run([`${name}.js`], [{ name: `${token}.js`, type: 'file' }]);
        run([`${name}/a.js`], [{ name: token, type: 'directory' }]);
      };

      it.each(validNames)('should match %s', (name) => {
        expect(() => runNames(name)).not.toThrow();
      });

      it.each(invalidNames)('should not match %s', (name) => {
        expect(() =>
          run([`${name}.js`], [{ name: `${token}.js`, type: 'file' }]),
        ).toThrowError('rule did not passed');
        expect(() =>
          run([`${name}/a.js`], [{ name: token, type: 'directory' }]),
        ).toThrowError('rule did not passed');
      });
    });

    describe('Edge Cases:', () => {
      it(`should throw when a rule matches 2 dirs (dirA, dirB), the rule first
          doesn't satisfiy dirA's children neither dirB's. But it satisfies
          them in conjunction`, () => {
        const files = [
          './dirA/index.js',
          './dirA/X.js',
          './dirB/index.js',
          './dirB/Y.js',
        ];

        const configObject: Rules = [
          {
            name: '[camelCase]',
            type: 'directory',
            rules: [
              { name: 'index.js', type: 'file' },
              { name: 'X.js', type: 'file' },
              { name: 'Y.js', type: 'file' },
            ],
          },
        ];

        expect(() => run(files, configObject)).toThrowError(
          `${JSON.stringify(
            (configObject[0] as DirectoryRule).rules?.[2],
          )}, deep: 2, rule did not passed at: ./dirA, rulePath: rules[0].rules[2]`,
        );
      });

      it(`should throw when a rule matches 2 dirs (dirA, dirB), dirB's children
          are a subset of dirA's. the rule first satisfies dirA's children but does
          not for dirB's`, () => {
        const files = [
          './dirA/index.js',
          './dirA/X.js',
          './dirA/Y.js',
          './dirB/Y.js',
        ];

        const configObject: Rules = [
          {
            name: '[camelCase]',
            type: 'directory',
            rules: [
              { name: 'index.js', type: 'file' },
              { name: 'X.js', type: 'file' },
              { name: 'Y.js', type: 'file' },
            ],
          },
        ];

        expect(() => run(files, configObject)).toThrowError(
          `${JSON.stringify(
            (configObject[0] as DirectoryRule).rules?.[0],
          )}, deep: 2, rule did not passed at: ./dirB, rulePath: rules[0].rules[0]`,
        );
      });

      it(`should throw when a rule matches 2 dirs (dirA, dirB), dirB's children
          are a subset of dirA's. the rule first satisfies dirB's children but does
          not for dirB's`, () => {
        const files = [
          './dirB/Y.js',
          './dirA/index.js',
          './dirA/X.js',
          './dirA/Y.js',
        ];

        const configObject: Rules = [
          {
            name: '[camelCase]',
            type: 'directory',
            rules: [
              { name: 'index.js', type: 'file' },
              { name: 'X.js', type: 'file' },
              { name: 'Y.js', type: 'file' },
            ],
          },
        ];

        expect(() => run(files, configObject)).toThrowError(
          `${JSON.stringify(
            (configObject[0] as DirectoryRule).rules?.[0],
          )}, deep: 2, rule did not passed at: ./dirB, rulePath: rules[0].rules[0]`,
        );
      });

      it(`should throw when a rule matches 2 dirs (dirA, dirB) and its
          directory rules are not satisfied per dir`, () => {
        const files = [
          './dirA/subA/x.js',
          './dirA/subB/x.js',
          './dirB/subA/x.js',
          './dirB/subC/x.js',
        ];

        const configObject: Rules = [
          {
            name: '[camelCase]',
            type: 'directory',
            rules: [
              { name: 'subA', type: 'directory' },
              { name: 'subB', type: 'directory' },
              { name: 'subC', type: 'directory' },
            ],
          },
        ];

        expect(() => run(files, configObject)).toThrowError(
          `${JSON.stringify(
            (configObject[0] as DirectoryRule).rules?.[2],
          )}, deep: 2, rule did not passed at: ./dirA, rulePath: rules[0].rules[2]`,
        );
      });
    });

    describe('RegExp:', () => {
      it('should validate regexp (also as string) dirnames', () => {
        const files = [
          './src/index.js',
          './.srcNice/index.js',
          './srcThisWorksToo/index.js',
        ];

        const configObject: Rules = [
          {
            name: /src.*/,
            type: 'directory',
            rules: [{ name: 'index.js', type: 'file' }],
          },
        ];

        const configObject2: Rules = [
          {
            name: '/src.*/',
            type: 'directory',
            rules: [{ name: 'index.js', type: 'file' }],
          },
        ];

        expect(() => {
          run(files, configObject);
          run(files, configObject2);
        }).not.toThrow();
      });

      it('should throw because a dirname does not match regex', () => {
        const files = [
          './src/index.js',
          './srrcNice/index.js',
          './srcThisWorksToo/index.js',
        ];

        const configObject: Rules = [
          {
            name: /src.*/,
            type: 'directory',
            rules: [{ name: 'index.js', type: 'file' }],
          },
        ];

        expect(() => run(files, configObject)).toThrowError(
          'srrcNice/index.js, was not validated',
        );
      });
    });

    describe('[camelCase]:', () => {
      it('should validate camelcase dirnames', () => {
        const files = [
          './src/index.js',
          './srcOmg/index.js',
          './srcLul/index.js',
        ];

        const configObject: Rules = [
          {
            name: '[camelCase]',
            type: 'directory',
            rules: [{ name: 'index.js', type: 'file' }],
          },
        ];

        expect(() => run(files, configObject)).not.toThrow();
      });

      it('should throw because one dirname is not camelcased', () => {
        const files = ['./src/index.js', './SRC/index.js', './srcLul/index.js'];

        const configObject: Rules = [
          {
            name: '[camelCase]',
            type: 'directory',
            rules: [{ name: 'index.js', type: 'file' }],
          },
        ];

        expect(() => run(files, configObject)).toThrowError(
          'SRC/index.js, was not validated',
        );
      });
    });
  });
}
