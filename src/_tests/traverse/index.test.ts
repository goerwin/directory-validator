import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { TraverseResult, TraverseTree } from '../../traverse';
import {
  generateAsciiTree,
  generateJsonTree,
  traverse,
  traverseTree,
} from '../../traverse';
import { dim } from '../../utils';

const fileByPath = (result: TraverseResult, filePath: string) =>
  result.files.find((el) => el.path === filePath);
const dirByPath = (result: TraverseResult, dirPath: string) =>
  result.dirs.find((el) => el.path === dirPath);

function makeTmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'directory-validator-'));
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

describe('Traverse:', () => {
  it('lists files and dirs with their metadata', () => {
    const tree: TraverseTree = {
      files: ['README.md', 'keep.txt'],
      dirs: {
        src: { files: ['index.js'], dirs: {} },
        empty: { files: [], dirs: {} },
      },
    };

    const result = traverseTree(tree);

    expect(result.files).toEqual([
      expect.objectContaining({
        name: 'README',
        base: 'README.md',
        ext: '.md',
        path: 'README.md',
        isIgnored: false,
      }),
      expect.objectContaining({
        name: 'keep',
        base: 'keep.txt',
        ext: '.txt',
        path: 'keep.txt',
        isIgnored: false,
      }),
      expect.objectContaining({
        name: 'index',
        base: 'index.js',
        ext: '.js',
        path: 'src/index.js',
        isIgnored: false,
      }),
    ]);
    expect(result.dirs).toEqual([
      expect.objectContaining({
        name: 'src',
        path: 'src',
        isIgnored: false,
        isEmpty: false,
      }),
      expect.objectContaining({
        name: 'empty',
        path: 'empty',
        isIgnored: false,
        isEmpty: true,
      }),
    ]);
  });

  it.each([
    [['skip.test.js'], ['skip.test.js']],
    [['./skip.test.js'], ['skip.test.js']],
    [['**/*.test.js'], ['a/skip.test.js', 'skip.test.js']],
    [
      ['**/.*', '*.txt'],
      ['.env', '.github/.env', 'keep.txt'],
    ],
  ])('marks files matched by ignoreFiles %j', (ignoreFiles, expected) => {
    const root = makeTmpDir();
    [
      '.env',
      '.github/.env',
      '.github/ci.yml',
      'a/skip.test.js',
      'keep.txt',
      'node_modules/skip.test.js',
      'skip.test.js',
    ].forEach((file) => {
      fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), '');
    });

    const { files } = traverse(root, {
      ignoreFiles,
      ignoreDirs: ['node_modules'],
    });

    expect(
      files
        .filter((el) => el.isIgnored)
        .map((el) => el.path)
        .sort(),
    ).toEqual(expected.map((el) => path.normalize(el)));
  });

  it('marks dirs matched by ignoreDirs and prunes them', () => {
    const tree: TraverseTree = {
      files: ['keep.txt'],
      dirs: {
        node_modules: { files: ['x.js'], dirs: {} },
      },
    };

    const result = traverseTree(tree, { ignoreDirs: ['node_modules'] });

    expect(dirByPath(result, 'node_modules')?.isIgnored).toBe(true);
    expect(fileByPath(result, 'node_modules/x.js')).toBeUndefined();
  });

  it('normalizes a trailing slash in ignoreDirs', () => {
    const tree: TraverseTree = {
      files: [],
      dirs: {
        dist: { files: ['a.js'], dirs: {} },
      },
    };

    const result = traverseTree(tree, { ignoreDirs: ['dist/'] });

    expect(dirByPath(result, 'dist')?.isIgnored).toBe(true);
  });

  it.each([
    ['dist', ['dist']],
    ['./dist', ['dist']],
    ['dist/**', ['dist']],
    ['**/dist', ['dist', 'src/dist']],
    ['src/*', ['src/dist', 'src/lib']],
    ['{dist,src/lib}', ['dist', 'src/lib']],
  ])('ignores dirs with the glob %s', (glob, expected) => {
    const dir = (dirs: TraverseTree['dirs'] = {}): TraverseTree => ({
      files: ['a.js'],
      dirs,
    });
    const tree = dir({
      dist: dir(),
      src: dir({ dist: dir(), lib: dir() }),
    });

    const { dirs } = traverseTree(tree, { ignoreDirs: [glob] });

    expect(dirs.filter((el) => el.isIgnored).map((el) => el.path)).toEqual(
      expected.map((el) => path.normalize(el)),
    );
  });

  it('does not read ignored dirs', () => {
    const readDir = vi.fn(() => ({ files: ['a.js'], dirs: {} }));
    const tree: TraverseTree = {
      gitignore: 'build/',
      files: [],
      dirs: { node_modules: readDir, build: readDir, src: readDir },
    };

    const { files } = traverseTree(tree, {
      ignoreDirs: ['node_modules'],
      useGitIgnore: true,
    });

    expect(readDir).toHaveBeenCalledTimes(1);
    expect(files.map((el) => el.path)).toEqual([path.join('src', 'a.js')]);
  });

  it('does not ignore anything by default', () => {
    const tree: TraverseTree = {
      gitignore: '*.log',
      files: ['keep.txt', 'skip.log'],
      dirs: {},
    };

    const result = traverseTree(tree);

    expect(fileByPath(result, 'skip.log')?.isIgnored).toBe(false);
  });

  it('ignores files matched by the root gitignore', () => {
    const tree: TraverseTree = {
      gitignore: '*.log',
      files: ['keep.txt', 'skip.log'],
      dirs: {
        src: { files: ['a.log'], dirs: {} },
      },
    };

    const result = traverseTree(tree, { useGitIgnore: true });

    expect(fileByPath(result, 'keep.txt')?.isIgnored).toBe(false);
    expect(fileByPath(result, 'skip.log')?.isIgnored).toBe(true);
    expect(fileByPath(result, 'src/a.log')?.isIgnored).toBe(true);
  });

  it('ignores dirs matched by the root gitignore and prunes them', () => {
    const tree: TraverseTree = {
      gitignore: 'build/',
      files: ['keep.txt'],
      dirs: {
        build: { files: ['x.js'], dirs: {} },
      },
    };

    const result = traverseTree(tree, { useGitIgnore: true });

    expect(dirByPath(result, 'build')?.isIgnored).toBe(true);
    expect(fileByPath(result, 'build/x.js')).toBeUndefined();
  });

  it('re-includes files with a gitignore negation', () => {
    const tree: TraverseTree = {
      gitignore: '*.log\n!keep.log',
      files: ['keep.log', 'skip.log'],
      dirs: {},
    };

    const result = traverseTree(tree, { useGitIgnore: true });

    expect(fileByPath(result, 'keep.log')?.isIgnored).toBe(false);
    expect(fileByPath(result, 'skip.log')?.isIgnored).toBe(true);
  });

  it('lets a nested gitignore negation win over a root pattern', () => {
    const tree: TraverseTree = {
      gitignore: '*.log',
      files: ['keep.txt'],
      dirs: {
        sub: {
          gitignore: '!keep.log',
          files: ['keep.log', 'skip.log'],
          dirs: {},
        },
      },
    };

    const result = traverseTree(tree, { useGitIgnore: true });

    expect(fileByPath(result, 'sub/keep.log')?.isIgnored).toBe(false);
    expect(fileByPath(result, 'sub/skip.log')?.isIgnored).toBe(true);
  });

  it.each(['build', 'b[u]*?\\ld'])(
    'lets a nested gitignore re-include the dir %s with its contents',
    (name) => {
      const tree: TraverseTree = {
        gitignore: 'b*/\n*.log',
        files: [],
        dirs: {
          sub: {
            gitignore: '!b*/',
            files: [],
            dirs: { [name]: { files: ['keep.js', 'skip.log'], dirs: {} } },
          },
          [name]: { files: ['a.js'], dirs: {} },
        },
      };

      const result = traverseTree(tree, { useGitIgnore: true });

      expect(dirByPath(result, name)?.isIgnored).toBe(true);
      expect(dirByPath(result, `sub/${name}`)?.isIgnored).toBe(false);
      expect(fileByPath(result, `sub/${name}/keep.js`)?.isIgnored).toBe(false);
      expect(fileByPath(result, `sub/${name}/skip.log`)?.isIgnored).toBe(true);
    },
  );

  it('matches the case of gitignore patterns', () => {
    const tree: TraverseTree = {
      gitignore: 'build/\n*.log',
      files: ['a.LOG'],
      dirs: { Build: { files: ['a.js'], dirs: {} } },
    };

    const result = traverseTree(tree, { useGitIgnore: true });
    expect(fileByPath(result, 'a.LOG')?.isIgnored).toBe(false);
    expect(dirByPath(result, 'Build')?.isIgnored).toBe(false);

    const caseInsensitiveResult = traverseTree(
      { ...tree, isCaseInsensitive: true },
      { useGitIgnore: true },
    );
    expect(fileByPath(caseInsensitiveResult, 'a.LOG')?.isIgnored).toBe(true);
    expect(dirByPath(caseInsensitiveResult, 'Build')?.isIgnored).toBe(true);
  });

  it('matches the case of gitignore patterns like the disk does', () => {
    const root = makeTmpDir();
    fs.writeFileSync(path.join(root, '.gitignore'), '*.log');
    fs.writeFileSync(path.join(root, 'a.LOG'), '');

    const result = traverse(root, { useGitIgnore: true });

    expect(fileByPath(result, 'a.LOG')?.isIgnored).toBe(
      fs.existsSync(path.join(root, 'A.log')),
    );
  });

  it('matches the case of gitignore patterns next to a .GITIGNORE dir', () => {
    const root = makeTmpDir();
    fs.writeFileSync(path.join(root, '.gitignore'), '*.log');
    fs.writeFileSync(path.join(root, 'a.LOG'), '');
    // Both can only exist if the disk is case-sensitive
    if (fs.existsSync(path.join(root, '.GITIGNORE'))) {
      return;
    }
    fs.mkdirSync(path.join(root, '.GITIGNORE'));

    const result = traverse(root, { useGitIgnore: true });

    expect(fileByPath(result, 'a.LOG')?.isIgnored).toBe(false);
  });

  it('does not read a gitignore inside a gitignored dir', () => {
    const tree: TraverseTree = {
      gitignore: 'dist/',
      files: [],
      dirs: {
        dist: {
          gitignore: '!keep.log',
          files: ['keep.log'],
          dirs: {},
        },
      },
    };

    const result = traverseTree(tree, { useGitIgnore: true });

    expect(fileByPath(result, 'dist/keep.log')).toBeUndefined();
  });

  it('renders ignored and empty items in the ascii tree', () => {
    const tree: TraverseTree = {
      gitignore: '*.log',
      files: ['keep.txt', 'a.log'],
      dirs: {
        node_modules: { files: ['x.js'], dirs: {} },
        empty: { files: [], dirs: {} },
      },
    };
    const { files, dirs } = traverseTree(tree, {
      ignoreDirs: ['node_modules'],
      useGitIgnore: true,
    });

    const asciiTree = generateAsciiTree('root', [
      ...files,
      ...dirs.filter((el) => el.isIgnored || el.isEmpty),
    ]);

    expect(asciiTree).toContain(`a.log ${dim('[File Ignored]')}`);
    expect(asciiTree).toContain(`node_modules ${dim('[Directory Ignored]')}`);
    expect(asciiTree).toContain(`empty ${dim('[Empty Directory]')}`);
    expect(asciiTree).toContain('keep.txt');
    expect(asciiTree).not.toContain('keep.txt ');
  });

  it('draws the connectors of nested siblings in the ascii tree', () => {
    const { files } = traverseTree({
      files: ['z.txt'],
      dirs: {
        a: {
          files: ['1.txt'],
          dirs: { b: { files: ['2.txt', '3.txt'], dirs: {} } },
        },
      },
    });

    expect(generateAsciiTree('/any/root', files)?.split('\n')).toEqual([
      'root',
      '├── a',
      '│   ├── 1.txt',
      '│   └── b',
      '│       ├── 2.txt',
      '│       └── 3.txt',
      '└── z.txt',
    ]);
  });

  it('renders many files in the same folder', () => {
    const names = Array.from({ length: 100_000 }, (_, i) => `${i}.txt`);
    const { files } = traverseTree({ files: names, dirs: {} });

    const asciiTree = generateAsciiTree(process.cwd(), files);

    expect(asciiTree?.split('\n')).toHaveLength(names.length + 1);
  });

  it('traverses a huge number of files in the same subfolder', () => {
    const names = Array.from({ length: 200_000 }, (_, i) => `${i}.txt`);
    const { files } = traverseTree({
      files: [],
      dirs: { sub: { files: names, dirs: {} } },
    });

    expect(files).toHaveLength(names.length);
  });

  it('does not follow symlinks to a parent dir', () => {
    const root = makeTmpDir();
    ['a', 'b'].forEach((name) => {
      fs.mkdirSync(path.join(root, name));
      fs.writeFileSync(path.join(root, name, 'file.txt'), '');
      fs.symlinkSync('..', path.join(root, name, 'up'), 'dir');
    });
    fs.symlinkSync('a', path.join(root, 'link'), 'dir');

    const { files, dirs } = traverse(root);

    expect(files.map((el) => el.path).sort()).toEqual(
      ['a', 'b', 'link'].map((name) => path.join(name, 'file.txt')),
    );
    expect(dirs.filter((el) => el.isEmpty).map((el) => el.name)).toEqual([
      'up',
      'up',
      'up',
    ]);
  });

  it('ignores files inside symlinked dirs', () => {
    const root = makeTmpDir();
    const target = makeTmpDir();
    fs.mkdirSync(path.join(target, 'sub'));
    fs.writeFileSync(path.join(target, 'a.test.js'), '');
    fs.writeFileSync(path.join(target, 'sub', 'b.test.js'), '');
    fs.writeFileSync(path.join(target, 'sub', 'keep.js'), '');
    fs.symlinkSync(target, path.join(root, 'link'), 'dir');
    fs.symlinkSync('.', path.join(root, 'loop'), 'dir');

    const { files } = traverse(root, { ignoreFiles: ['**/*.test.js'] });

    expect(
      files
        .filter((el) => !el.isIgnored)
        .map((el) => el.path)
        .sort(),
    ).toEqual([path.join('link', 'sub', 'keep.js')]);
  });

  // Root can read everything
  it.skipIf(process.getuid?.() === 0)(
    'throws if the target of a symlink is unreadable',
    () => {
      const root = makeTmpDir();
      const secret = makeTmpDir();
      fs.mkdirSync(path.join(secret, 'dir'));
      fs.symlinkSync(path.join(secret, 'dir'), path.join(root, 'link'), 'dir');
      fs.chmodSync(secret, 0o000);
      onTestFinished(() => fs.chmodSync(secret, 0o700));

      expect(() => traverse(root)).toThrowError('EACCES');
      expect(() => traverse(root, { ignoreDirs: ['link'] })).not.toThrow();
    },
  );

  it('lists a dir named __proto__', () => {
    const root = makeTmpDir();
    fs.mkdirSync(path.join(root, '__proto__'));
    fs.writeFileSync(path.join(root, '__proto__', 'a.js'), '');

    const { files, dirs } = traverse(root);

    expect(dirs.map((el) => el.path)).toEqual(['__proto__']);
    expect(files.map((el) => el.path)).toEqual([
      path.join('__proto__', 'a.js'),
    ]);
  });

  it('lists broken symlinks as files', () => {
    const root = makeTmpDir();
    fs.symlinkSync('missing', path.join(root, 'broken'));
    fs.symlinkSync('missing', path.join(root, '.gitignore'));

    const { files } = traverse(root, { useGitIgnore: true });

    expect(files.map((el) => el.path).sort()).toEqual(['.gitignore', 'broken']);
  });

  // Root can read everything
  it.skipIf(process.getuid?.() === 0)('throws if a dir is unreadable', () => {
    const root = makeTmpDir();
    const dir = path.join(root, 'secret');
    fs.mkdirSync(dir, { mode: 0o000 });
    onTestFinished(() => fs.chmodSync(dir, 0o700));

    expect(() => traverse(root)).toThrowError('EACCES');
    expect(() => traverse(root, { ignoreDirs: ['secret'] })).not.toThrow();
  });

  it('builds a json tree rooted at the given rootPath name', () => {
    const { files, dirs } = traverseTree({
      files: ['keep.txt'],
      dirs: {},
    });

    const jsonTree = generateJsonTree('root', [
      ...files,
      ...dirs.filter((el) => el.isIgnored || el.isEmpty),
    ]);

    expect(jsonTree?.type).toBe('directory');
    expect(jsonTree?.name).toBe('root');
  });
});
