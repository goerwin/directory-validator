import * as fs from 'node:fs';
import * as path from 'node:path';
import ignore, { type Ignore } from 'ignore';
import { dim } from './utils.ts';

export type TraversedFile = {
  name: string;
  base: string;
  ext: string;
  path: string;
  isIgnored: boolean;
};

export type TraversedDir = {
  name: string;
  path: string;
  isIgnored: boolean;
  isEmpty: boolean;
};

export type TraverseOptions = {
  /** Globs relative to the traversed dir, same for ignoreDirs */
  ignoreFiles?: string[];
  ignoreDirs?: string[];
  useGitIgnore?: boolean;
};

export type TraverseResult = {
  files: TraversedFile[];
  dirs: TraversedDir[];
};

export type TraverseTree = {
  files: string[];
  /** Functions are only called for non ignored dirs */
  dirs: Record<string, TraverseTree | (() => TraverseTree)>;
  gitignore?: string;
  /** Whether the disk ignores the case of the names, only set with gitignore */
  isCaseInsensitive?: boolean;
};

export type TreeNode =
  | ({ type: 'file' } & TraversedFile)
  | ({ type: 'directory'; children: TreeNode[] } & TraversedDir);

type IgnoreOptions = {
  isDirIgnored: (relPath: string) => boolean;
  useGitIgnore: boolean;
};

type GitignoreContext = {
  base: string;
  ig: Ignore;
};

function toPosixPath(relPath: string) {
  return relPath.replaceAll(path.sep, '/');
}

function getSymlinkType(filePath: string) {
  try {
    const stats = fs.statSync(filePath);
    if (stats.isFile()) return 'file';
    return stats.isDirectory() ? 'directory' : undefined;
  } catch (err) {
    const { code = '' } = err as NodeJS.ErrnoException;
    // Broken symlinks count as files. If the target can't be read, reading it
    // as a dir reports the error, unless it's ignored
    return ['ENOENT', 'ENOTDIR', 'ELOOP'].includes(code) ? 'file' : 'directory';
  }
}

function getEntryType(entry: fs.Dirent, entryPath: string) {
  if (entry.isSymbolicLink()) return getSymlinkType(entryPath);
  if (entry.isFile()) return 'file';
  return entry.isDirectory() ? 'directory' : undefined;
}

function loadGitignoreContexts(
  tree: TraverseTree,
  relPosixPath: string,
  parentContexts: GitignoreContext[],
): GitignoreContext[] {
  if (tree.gitignore === undefined) {
    return parentContexts;
  }

  const ig = ignore({ ignorecase: !!tree.isCaseInsensitive });
  ig.add(tree.gitignore.split(/\r?\n/));

  return [...parentContexts, { base: relPosixPath, ig }];
}

function getRelToBase(relPosixPath: string, base: string) {
  return base === '.' ? relPosixPath : relPosixPath.slice(base.length + 1);
}

function isGitignored(relPosixPath: string, contexts: GitignoreContext[]) {
  for (let i = contexts.length - 1; i >= 0; i -= 1) {
    const { base, ig } = contexts[i];
    if (base !== '.' && !relPosixPath.startsWith(`${base}/`)) {
      continue;
    }

    const result = ig.test(getRelToBase(relPosixPath, base));

    if (result.ignored || result.unignored) {
      return result.ignored;
    }
  }

  return false;
}

/**
 * An upper .gitignore can ignore a dir that a nested one re-includes. Re-include
 * it in the upper one too, otherwise it would ignore all of the dir's contents
 */
function reincludeDir(relPosixPath: string, contexts: GitignoreContext[]) {
  contexts.forEach(({ base, ig }) => {
    const relToBase = getRelToBase(relPosixPath, base);
    if (ig.test(relToBase).ignored) {
      // In an array, so that a name with line breaks is a single pattern
      ig.add([`!/${relToBase.replace(/[\\*?[]/g, '\\$&')}`]);
    }
  });
}

function getGlobMatcher(globs: string[] = []) {
  const patterns = globs.map((el) => path.normalize(el));
  return (relPath: string) =>
    patterns.some((el) => path.matchesGlob(relPath, el));
}

function getDirGlobMatcher(globs?: string[]) {
  const isMatch = getGlobMatcher(globs);
  // With the trailing slash, globs like 'dir/**' match the dir itself
  return (relPath: string) => isMatch(`${relPath}/`);
}

function walkTree(
  tree: TraverseTree,
  relPath: string,
  ignoreOptions: IgnoreOptions,
  gitignoreContexts: GitignoreContext[],
): TraverseResult {
  const { isDirIgnored, useGitIgnore } = ignoreOptions;
  const files: TraversedFile[] = [];
  const dirs: TraversedDir[] = [];

  tree.files.forEach((name) => {
    const childRelPath = path.join(relPath, name);
    const childRelPosixPath = toPosixPath(childRelPath);
    const parsed = path.parse(name);

    files.push({
      name: parsed.name,
      base: parsed.base,
      ext: parsed.ext,
      path: childRelPath,
      isIgnored: isGitignored(childRelPosixPath, gitignoreContexts),
    });
  });

  Object.keys(tree.dirs).forEach((name) => {
    const childRelPath = path.join(relPath, name);
    const childRelPosixPath = toPosixPath(childRelPath);

    const isIgnored =
      isDirIgnored(childRelPath) ||
      isGitignored(`${childRelPosixPath}/`, gitignoreContexts);

    if (isIgnored) {
      dirs.push({ name, path: childRelPath, isIgnored, isEmpty: false });
      return;
    }

    reincludeDir(`${childRelPosixPath}/`, gitignoreContexts);

    const child = tree.dirs[name];
    const childTree = typeof child === 'function' ? child() : child;
    const isEmpty =
      childTree.files.length === 0 && Object.keys(childTree.dirs).length === 0;

    dirs.push({ name, path: childRelPath, isIgnored, isEmpty });

    const childContexts = useGitIgnore
      ? loadGitignoreContexts(childTree, childRelPosixPath, gitignoreContexts)
      : gitignoreContexts;
    const childResult = walkTree(
      childTree,
      childRelPath,
      ignoreOptions,
      childContexts,
    );
    // Spreading into push() overflows the stack with many elements
    for (const file of childResult.files) files.push(file);
    for (const dir of childResult.dirs) dirs.push(dir);
  });

  return { files, dirs };
}

export function traverseTree(
  tree: TraverseTree,
  options: Omit<TraverseOptions, 'ignoreFiles'> = {},
): TraverseResult {
  const useGitIgnore = !!options.useGitIgnore;
  const gitignoreContexts = useGitIgnore
    ? loadGitignoreContexts(tree, '.', [])
    : [];

  return walkTree(
    tree,
    '',
    {
      isDirIgnored: getDirGlobMatcher(options.ignoreDirs),
      useGitIgnore,
    },
    gitignoreContexts,
  );
}

function readTree(
  dirPath: string,
  useGitIgnore: boolean,
  parentDirIds: string[] = [],
): TraverseTree {
  const files: string[] = [];
  // Without a prototype, a dir named __proto__ is like any other
  const dirs: TraverseTree['dirs'] = Object.create(null);
  const { dev, ino } = fs.statSync(dirPath, { bigint: true });
  const dirId = `${dev}:${ino}`;

  // A symlink to a parent dir would be followed forever
  if (parentDirIds.includes(dirId)) {
    return { files, dirs };
  }

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  entries.forEach((entry) => {
    const entryPath = path.join(dirPath, entry.name);
    const type = getEntryType(entry, entryPath);
    if (type === 'file') {
      files.push(entry.name);
    } else if (type === 'directory') {
      dirs[entry.name] = () =>
        readTree(entryPath, useGitIgnore, [...parentDirIds, dirId]);
    }
  });

  const gitignorePath = path.join(dirPath, '.gitignore');
  const gitignore =
    useGitIgnore && files.includes('.gitignore') && fs.existsSync(gitignorePath)
      ? fs.readFileSync(gitignorePath, 'utf8')
      : undefined;

  return {
    files,
    dirs,
    gitignore,
    isCaseInsensitive:
      gitignore !== undefined &&
      !entries.some((el) => el.name === '.GITIGNORE') &&
      fs.existsSync(path.join(dirPath, '.GITIGNORE')),
  };
}

/** Files inside symlinked dirs are not included, globSync doesn't follow them */
function getIgnoredFiles(
  dirPath: string,
  globs: string[],
  dirs: TraversedDir[],
): Set<string> {
  const ignoredDirs = new Set(
    dirs.filter((el) => el.isIgnored).map((el) => el.path),
  );
  const getRelPath = (el: fs.Dirent) =>
    path.relative(dirPath, path.join(el.parentPath, el.name));

  return new Set(
    fs
      .globSync(globs, {
        cwd: dirPath,
        withFileTypes: true,
        // Don't read the ignored dirs
        exclude: (el) => ignoredDirs.has(getRelPath(el)),
      })
      .map(getRelPath),
  );
}

export function traverse(
  dirPath: string,
  { ignoreFiles = [], ...options }: TraverseOptions = {},
): TraverseResult {
  const { files, dirs } = traverseTree(
    readTree(dirPath, !!options.useGitIgnore),
    options,
  );
  // Neither is enough: only globSync matches '**/.*' inside dot dirs, and only
  // the matcher matches files inside symlinked dirs
  const ignoredFiles = getIgnoredFiles(dirPath, ignoreFiles, dirs);
  const isFileIgnored = getGlobMatcher(ignoreFiles);

  return {
    files: files.map((el) => ({
      ...el,
      isIgnored:
        el.isIgnored || ignoredFiles.has(el.path) || isFileIgnored(el.path),
    })),
    dirs,
  };
}

export function generateJsonTree(
  rootPath: string,
  items: Array<TraversedFile | TraversedDir>,
): TreeNode | undefined {
  const rootPathName = path.basename(rootPath);
  const isFileItem = (
    item: TraversedFile | TraversedDir,
  ): item is TraversedFile => 'base' in item;

  function childrenGenerator(
    item: TraversedFile | TraversedDir,
    parentDirDirs: string[],
    parentDirs: string[],
    siblings: TreeNode[] = [],
  ): TreeNode[] {
    if (parentDirs.length === 0) {
      return [
        ...siblings,
        isFileItem(item)
          ? { type: 'file', ...item }
          : { type: 'directory', children: [], ...item },
      ];
    }

    // Get the new Siblings for newItem
    const newParentPath = parentDirDirs
      .slice(0, parentDirDirs.length - (parentDirs.length - 1))
      .join('/');
    const newItem = siblings.find((el) => el.path === newParentPath);
    const newSiblings =
      (newItem && newItem.type === 'directory' && newItem.children) || [];
    return [
      ...siblings.filter((el) => el.path !== newParentPath),
      {
        type: 'directory',
        name: parentDirs[0],
        path: newParentPath,
        isEmpty: false,
        isIgnored: false,
        children: childrenGenerator(
          item,
          parentDirDirs,
          parentDirs.slice(1),
          newSiblings,
        ),
      },
    ];
  }

  return items
    .sort((item1, item2) => (item1.path < item2.path ? -1 : 1))
    .reduce<TreeNode[]>((result, item) => {
      const parentDir = path.dirname(item.path);
      const parentDirDirs = [
        rootPathName,
        ...(parentDir === '.' ? [] : parentDir.split(path.sep)),
      ];
      return childrenGenerator(item, parentDirDirs, parentDirDirs, result);
    }, [])[0];
}

export function generateAsciiTree(
  rootPath: string,
  items: Array<TraversedFile | TraversedDir>,
): string | null {
  const jsonTree = generateJsonTree(rootPath, items);

  function childrenTree(children: TreeNode[], prefix = ''): string {
    return children
      .map((child, index) => {
        const isLast = index === children.length - 1;
        const separator = isLast ? '└──' : '├──';
        let name: string;
        let childrensChildren: TreeNode[] = [];

        if (child.type === 'file') {
          name = child.base;
          if (child.isIgnored) {
            name += ` ${dim('[File Ignored]')}`;
          }
        } else {
          name = child.name;
          childrensChildren = child.children;
          if (child.isEmpty) {
            name += ` ${dim('[Empty Directory]')}`;
          }
          if (child.isIgnored) {
            name += ` ${dim('[Directory Ignored]')}`;
          }
        }

        return (
          `\n${prefix}${separator} ${name}` +
          childrenTree(childrensChildren, `${prefix}${isLast ? ' ' : '│'}   `)
        );
      })
      .join('');
  }

  if (!jsonTree || !(jsonTree.type === 'directory')) {
    return null;
  }
  return `${jsonTree.name}${childrenTree(jsonTree.children)}`;
}
