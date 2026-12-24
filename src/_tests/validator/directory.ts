import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ValidatorRuleError } from '../../errors';
import type { DirectoryRule, Rules } from '../../types';
import { run } from '../../validator';

export function runDirectoryTests() {
  describe('Directories:', () => {
    it('should validate a basic directory', () => {
      const files = ['./src/nice file.js', './src/blue.conf'];

      const configObject: Rules = [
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

    it('should validate dir if it does not have rules', () => {
      const files = ['./src/index.js'];

      const configObject: Rules = [
        {
          name: 'src',
          type: 'directory',
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should validate dir and subdirs if it does not have rules', () => {
      const files = ['./src/index.js', './src/lul/index.js'];

      const configObject: Rules = [
        {
          name: 'src',
          type: 'directory',
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should throw because wrong name of directory', () => {
      const files = ['./src/nice file.js', './src/blue.conf'];

      const configObject: Rules = [
        {
          name: 'lol',
          type: 'directory',
          rules: [
            { name: 'nice file.js', type: 'file' },
            { name: 'blue.conf', type: 'file' },
          ],
        },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${JSON.stringify(configObject[0])}, deep: 1, rule did not passed`,
      );
    });

    it('should validate because optional directory as first and as last rule', () => {
      const files = ['./index.js'];

      const configObject: Rules = [
        { name: 'index.js', type: 'file' },
        {
          name: 'src',
          type: 'directory',
          isOptional: true,
          rules: [{ name: 'blue.conf', type: 'file' }],
        },
      ];

      const configObject2: Rules = [
        {
          name: 'src',
          type: 'directory',
          isOptional: true,
          rules: [{ name: 'blue.conf', type: 'file' }],
        },
        { name: 'index.js', type: 'file' },
      ];

      expect(() => {
        run(files, configObject);
        run(files, configObject2);
      }).not.toThrow();
    });

    it('should work for > 1 level deep directory', () => {
      const files = ['a/b/c.js'];

      const configObject: Rules = [
        {
          name: 'a',
          type: 'directory',
          rules: [
            {
              name: 'b',
              type: 'directory',
              rules: [
                {
                  type: 'file',
                  name: 'c.js',
                },
              ],
            },
          ],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should work for > 1 level deep optional directory', () => {
      const files = ['a/b/c.js'];

      const configObject: Rules = [
        {
          name: 'a',
          type: 'directory',
          rules: [
            {
              name: 'b',
              type: 'directory',
              isOptional: true,
              rules: [
                {
                  type: 'file',
                  name: 'c.js',
                },
              ],
            },
          ],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should throw because an optional dir rule fails', () => {
      const files = ['src/a.js'];

      const configObject: Rules = [
        {
          name: 'src',
          type: 'directory',
          isOptional: true,
          rules: [{ name: 'index.js', type: 'file' }],
        },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${JSON.stringify(
          (configObject[0] as DirectoryRule).rules?.[0],
        )}, deep: 2, rule did not passed at: ./src, rulePath: rules[0].rules[0]`,
      );
    });

    it('should expose rulePath on the thrown error', () => {
      const files = ['src/a.js'];

      const configObject: Rules = [
        {
          name: 'src',
          type: 'directory',
          rules: [{ name: 'index.js', type: 'file' }],
        },
      ];

      let err: unknown;
      try {
        run(files, configObject);
      } catch (e) {
        err = e;
      }

      expect(err).toBeInstanceOf(ValidatorRuleError);
      expect((err as ValidatorRuleError).rulePath).toBe('rules[0].rules[0]');
      expect((err as ValidatorRuleError).paths).toEqual(['.', 'src']);
    });

    it('should throw if dir rule fails', () => {
      const files: string[] = [];
      const configObject: Rules = [
        {
          name: 'lol',
          type: 'directory',
        },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${JSON.stringify(configObject[0])}, deep: 1, rule did not passed at: ., rulePath: rules[0]`,
      );
    });

    it('should validate if dir rule fails but is optional', () => {
      const files: string[] = [];
      const configObject: Rules = [
        {
          name: 'lol',
          type: 'directory',
          isOptional: true,
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should validate if multiname dir rule has no rules', () => {
      const files = ['src/index.js'];

      const configObject: Rules = [
        {
          name: '[camelCase]',
          type: 'directory',
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should validate if multiple dir rules match same dirs', () => {
      const files = [
        './src/index.js',
        './src/index2.js',
        './src2/index.js',
        './src2/index2.js',
      ];

      const configObject: Rules = [
        {
          name: '[camelCase]',
          type: 'directory',
          rules: [
            { name: 'index.js', type: 'file' },
            { name: 'index2.js', type: 'file' },
          ],
        },
        {
          name: 'src2',
          type: 'directory',
          rules: [
            { name: 'index.js', type: 'file' },
            { name: 'index2.js', type: 'file' },
          ],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should require a recursive dir in every dir that matches a pattern', () => {
      const getRules = (): Rules => [
        {
          name: '*',
          type: 'directory',
          rules: [
            {
              name: 'src',
              type: 'directory',
              isRecursive: true,
              rules: [{ name: 'index.js', type: 'file' }],
            },
            { name: '*', type: 'file', isOptional: true },
          ],
        },
      ];

      expect(() =>
        run(['p1/src/index.js', 'p2/src/index.js'], getRules()),
      ).not.toThrow();
      expect(() =>
        run(['p1/src/index.js', 'p2/other.js'], getRules()),
      ).toThrowError('rulePath: rules[0].rules[0]');
    });

    it.each(['*', '[camelCase]', '/^src$/'])(
      'should apply the rules of a recursive dir named %s to nested dirs',
      (name) => {
        const rules: Rules = [
          {
            name,
            type: 'directory',
            isRecursive: true,
            rules: [{ name: 'index.js', type: 'file' }],
          },
        ];

        expect(() =>
          run(['src/index.js', 'src/src/index.js'], rules),
        ).not.toThrow();
        expect(() => run(['src/index.js', 'src/src/a.js'], rules)).toThrowError(
          'rule did not passed at: ./src/src',
        );
      },
    );

    it('should validate many dirs quickly', () => {
      const names = Array.from({ length: 5 }, (_, i) => `file${i}.js`);
      const files = Array.from({ length: 2_000 }, (_, i) =>
        names.map((name) => `dir${i}/${name}`),
      ).flat();
      const rules: Rules = [
        {
          name: '*',
          type: 'directory',
          rules: names.map((name) => ({ name, type: 'file' })),
        },
      ];

      expect(() => run(files, rules)).not.toThrow();
    });

    describe('Dirs with only ignored contents:', () => {
      const getRules = (options: Partial<DirectoryRule> = {}): Rules => [
        { name: 'a', type: 'directory', ...options },
      ];

      it('should satisfy a required rule', () => {
        expect(() => run([], getRules(), [], ['a'])).not.toThrow();
        expect(() => run([], getRules(), [], ['a', 'a/b'])).not.toThrow();
        expect(() =>
          run(
            [],
            getRules({ rules: [{ name: 'b', type: 'directory' }] }),
            [],
            ['a', 'a/b'],
          ),
        ).not.toThrow();
      });

      it('should throw if the rule requires contents', () => {
        const rules = getRules({ rules: [{ name: 'x.js', type: 'file' }] });

        expect(() => run([], rules, [], ['a'])).toThrowError('rules[0]');
      });

      it('should not need to match a rule', () => {
        const rules = getRules({
          isOptional: true,
          rules: [{ name: 'x.js', type: 'file' }],
        });

        expect(() => run([], rules, [], ['a', 'other'])).not.toThrow();
      });
    });

    describe('EmptyDirs:', () => {
      it('should validate empty dir has no rules', () => {
        const files: string[] = [];
        const emptyDirs = ['src'];

        const configObject: Rules = [
          {
            name: 'src',
            type: 'directory',
          },
        ];

        expect(() => run(files, configObject, emptyDirs)).not.toThrow();
      });

      it('should throw if empty dir has rules', () => {
        const files: string[] = [];
        const emptyDirs = ['src'];

        const configObject: Rules = [
          {
            name: 'src',
            type: 'directory',
            rules: [{ name: 'index.js', type: 'file' }],
          },
        ];

        expect(() => run(files, configObject, emptyDirs)).toThrowError(
          `${JSON.stringify(configObject[0])}, deep: 1, rule did not passed at: ., rulePath: rules[0]`,
        );
      });

      it('should throw if an empty dir is not validated', () => {
        const files: string[] = [];
        const emptyDirs = ['lol', 'src'];
        const configObject: Rules = [
          {
            name: 'lol',
            type: 'directory',
            isOptional: true,
          },
        ];

        expect(() => run(files, configObject, emptyDirs)).toThrowError(
          'src, was not validated',
        );
      });

      const dir = (
        name: string,
        rules: Rules = [],
        options: Partial<DirectoryRule> = {},
      ): DirectoryRule => ({ type: 'directory', name, rules, ...options });
      const optional = { isOptional: true };

      it.each<[string, string[], string[], () => Rules]>([
        [
          'only has empty dirs',
          [],
          ['T/A', 'T/B'],
          () => [dir('T', [dir('A'), dir('B')])],
        ],
        [
          'only has nested empty dirs',
          [],
          ['T/A/C'],
          () => [dir('T', [dir('A', [dir('C')])])],
        ],
        ['has no rules and an empty dir', [], ['T/A'], () => [dir('T')]],
        [
          'has no rules, a file and an empty dir',
          ['T/a.js'],
          ['T/A'],
          () => [dir('T')],
        ],
        [
          'matches a pattern and has an empty dir',
          [],
          ['T/A'],
          () => [dir('*', [dir('A')])],
        ],
        [
          'has an empty dir that matches a pattern',
          [],
          ['T/A'],
          () => [dir('T', [dir('*')])],
        ],
        [
          'has an empty dir that matches a pattern and a dir with files',
          ['T/B/b.js'],
          ['T/A'],
          () => [dir('T', [dir('*')])],
        ],
        [
          'is recursive and has empty dirs',
          [],
          ['T/A', 'T/T/A'],
          () => [dir('T', [dir('A', [], optional)], { isRecursive: true })],
        ],
        [
          'is empty and all its rules are optional',
          [],
          ['T'],
          () => [dir('T', [dir('A', [], optional)])],
        ],
        [
          'is empty, matches a pattern and all its rules are optional',
          ['B/A/a.js'],
          ['T'],
          () => [dir('*', [dir('A', [], optional)])],
        ],
        [
          'is empty and another matching rule requires contents',
          ['B/A/a.js'],
          ['T'],
          () => [dir('T'), dir('*', [dir('A')])],
        ],
      ])('should validate if dir %s', (_, files, emptyDirs, getRules) => {
        expect(() => run(files, getRules(), emptyDirs)).not.toThrow();
      });

      it.each<[string, string[], string[], () => Rules, string]>([
        [
          'a required dir is missing next to an empty one',
          [],
          ['T/A'],
          () => [dir('T', [dir('A'), dir('B')])],
          'rulePath: rules[0].rules[1]',
        ],
        [
          'a required file is missing next to an empty dir',
          [],
          ['T/A'],
          () => [dir('T', [{ type: 'file', name: 'a.js' }, dir('A')])],
          'rulePath: rules[0].rules[0]',
        ],
        [
          'the dir is missing',
          [],
          ['B'],
          () => [dir('B'), dir('T', [dir('A')])],
          'rulePath: rules[1]',
        ],
        [
          'a nested empty dir is not in the rules',
          [],
          ['T/A', 'T/X'],
          () => [dir('T', [dir('A')])],
          `${join('T', 'X')}, was not validated`,
        ],
      ])('should throw if %s', (_, files, emptyDirs, getRules, message) => {
        expect(() => run(files, getRules(), emptyDirs)).toThrowError(message);
      });
    });

    it('should work for > 1 level deep', () => {
      const files = ['a/b/c.js'];

      const configObject: Rules = [
        {
          name: 'a',
          type: 'directory',
          rules: [
            {
              name: 'b',
              type: 'directory',
              rules: [{ type: 'file', name: 'c.js' }],
            },
          ],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should work for > 1 level deep and dir rule first', () => {
      const files = ['file.js', 'file2.js', 'a/b/c.js'];

      const configObject: Rules = [
        {
          name: 'a',
          type: 'directory',
          rules: [
            {
              name: 'b',
              type: 'directory',
              rules: [{ type: 'file', name: 'c.js' }],
            },
          ],
        },
        { type: 'file', name: '[camelCase].js' },
        { type: 'file', name: 'lol', isOptional: true },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should work for > 1 level deep and dir rule last', () => {
      const files = ['file.js', 'file2.js', 'a/b/c.js'];

      const configObject: Rules = [
        { type: 'file', name: '[camelCase].js' },
        { type: 'file', name: 'lol', isOptional: true },
        {
          name: 'a',
          type: 'directory',
          rules: [
            {
              name: 'b',
              type: 'directory',
              rules: [{ type: 'file', name: 'c.js' }],
            },
          ],
        },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should work for > 1 level deep and dir rule not first/last', () => {
      const files = ['file.js', 'file2.js', 'a/b/c.js'];

      const configObject: Rules = [
        { type: 'file', name: '[camelCase].js' },
        {
          name: 'a',
          type: 'directory',
          rules: [
            {
              name: 'b',
              type: 'directory',
              rules: [{ type: 'file', name: 'c.js' }],
            },
          ],
        },
        { type: 'file', name: 'lol', isOptional: true },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    describe('*:', () => {
      it('should validate a basic directory', () => {
        const files = ['./src/file.js', './omg/file.js'];

        const configObject: Rules = [
          {
            name: '*',
            type: 'directory',
            rules: [{ name: 'file.js', type: 'file' }],
          },
        ];

        expect(() => run(files, configObject)).not.toThrow();
      });

      it('should work for > 1 level deep', () => {
        const files = ['a/b/c.js'];

        const configObject: Rules = [
          {
            name: '*',
            type: 'directory',
            rules: [
              {
                name: '*',
                type: 'directory',
                rules: [
                  {
                    type: 'file',
                    name: 'c.js',
                  },
                ],
              },
            ],
          },
        ];

        expect(() => run(files, configObject)).not.toThrow();
      });
    });
  });
}
