import { describe, expect, it } from 'vitest';
import type { Rules } from '../../types';
import { run } from '../../validator';

export function runFileTests() {
  describe('Files:', () => {
    it('should validate using only filenames', () => {
      const files = ['./.gitignore', './package.json'];

      const configObject: Rules = [
        { name: 'package.json', type: 'file' },
        { name: '.gitignore', type: 'file' },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should throw because a rule did not passed', () => {
      const files = ['./.gitignore', './package.lul'];

      const configObject: Rules = [
        { name: 'package.json', type: 'file' },
        { name: '.gitignore', type: 'file' },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${JSON.stringify(configObject[0])}, deep: 1, rule did not passed at: ., rulePath: rules[0]`,
      );
    });

    it('should throw if a required file is missing and there are no files', () => {
      const configObject: Rules = [{ name: 'package.json', type: 'file' }];

      expect(() => run([], configObject)).toThrowError('rulePath: rules[0]');
      expect(() =>
        run([], [{ name: 'package.json', type: 'file', isOptional: true }]),
      ).not.toThrow();
    });

    it('should throw if it has invalid files', () => {
      const files = ['./.gitignore', './package.json', 'extraneous.js'];

      const configObject: Rules = [
        { name: 'package', extension: /json/, type: 'file' },
        { name: '.gitignore', type: 'file' },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${files[2]}, was not validated`,
      );
    });

    it('should validate because rule is optional', () => {
      const files = ['./.gitignore', './package.json'];

      const configObject: Rules = [
        { name: 'package.json', type: 'file' },
        { name: 'optional.js', type: 'file', isOptional: true },
        { name: '.gitignore', type: 'file' },
      ];

      expect(() => run(files, configObject)).not.toThrow();
    });

    it('should throw because rule is not optional', () => {
      const files = ['./.gitignore', './package.json'];

      const configObject: Rules = [
        { name: 'package.json', type: 'file' },
        { name: 'optional.js', type: 'file' },
        { name: '.gitignore', type: 'file' },
      ];

      expect(() => run(files, configObject)).toThrowError(
        `${JSON.stringify(configObject[1])}, deep: 1, rule did not passed at: ., rulePath: rules[1]`,
      );
    });

    describe('Extension:', () => {
      it('should validate using string', () => {
        const files = ['./.gitignore', './package.json'];

        const configObject: Rules = [
          { name: 'package', extension: 'json', type: 'file' },
          { name: '.gitignore', type: 'file' },
        ];

        expect(() => run(files, configObject)).not.toThrow();
      });

      it('should throw because wrong string extension', () => {
        const files = ['./.gitignore', './package.json'];

        const configObject: Rules = [
          { name: 'package', extension: '.json', type: 'file' },
          { name: '.gitignore', type: 'file' },
        ];

        expect(() => run(files, configObject)).toThrowError(
          `${JSON.stringify(configObject[0])}, deep: 1, rule did not passed at: ., rulePath: rules[0]`,
        );
      });

      it('should validate using regex', () => {
        const files = ['./.gitignore', './package.json'];

        const configObject: Rules = [
          { name: 'package', extension: /(json|js)/, type: 'file' },
          { name: '.gitignore', type: 'file' },
        ];

        expect(() => run(files, configObject)).not.toThrow();
      });

      it('should validate using regex as string', () => {
        const files = ['./.gitignore', './package.json'];

        const configObject: Rules = [
          { name: 'package', extension: '/(json|js)/', type: 'file' },
          { name: '.gitignore', type: 'file' },
        ];

        expect(() => run(files, configObject)).not.toThrow();
      });

      it('should throw because wrong regex extension', () => {
        const files = ['./.gitignore', './package.json'];

        const configObject: Rules = [
          { name: 'package', extension: /.(json|js)/, type: 'file' },
          { name: '.gitignore', type: 'file' },
        ];

        expect(() => run(files, configObject)).toThrowError(
          `${JSON.stringify(configObject[0])}, deep: 1, rule did not passed at: ., rulePath: rules[0]`,
        );
      });
    });

    describe('[camelCase]:', () => {
      it('should validate filenames starting camelcased', () => {
        const files = ['./camelizedNamedPogChamp.json', './package.json'];

        const configObject: Rules = [
          { name: '[camelCase].json', type: 'file' },
        ];

        expect(() => run(files, configObject)).not.toThrow();
      });

      it('should validate filenames ending camelcased', () => {
        const files = ['./_ERcamelizedNamedPogChamp'];

        const configObject: Rules = [{ name: '_ER[camelCase]', type: 'file' }];

        expect(() => run(files, configObject)).not.toThrow();
      });

      it('should throw because one file is not camelcased as first/last', () => {
        const files = [
          './camelizedNamedPogChamp.json',
          './package.json',
          './no-camelcase.js',
        ];

        const configObject: Rules = [
          { name: '[camelCase].json', type: 'file' },
        ];

        expect(() => run(files, configObject)).toThrowError(
          'no-camelcase.js, was not validated',
        );
      });
    });

    describe('*:', () => {
      it('should validate all files', () => {
        const files = ['./.gitignore', './package.json'];

        const configObject: Rules = [
          { name: 'package.json', type: 'file' },
          { name: '.*', type: 'file' },
        ];

        expect(() => run(files, configObject)).not.toThrow();
      });
    });

    describe('RegExp:', () => {
      it('should validate filenames', () => {
        const files = ['./index.js', './package.map'];

        const configObject: Rules = [{ name: /[a-z]\.(js|map)/, type: 'file' }];

        expect(() => run(files, configObject)).not.toThrow();
      });

      it('should throw because one file does not match', () => {
        const files = ['./index.js', './package.map', 'rip8.js'];

        const configObject: Rules = [{ name: /[a-z]\.(js|map)/, type: 'file' }];

        expect(() => run(files, configObject)).toThrowError(
          'rip8.js, was not validated',
        );
      });
    });
  });
}
