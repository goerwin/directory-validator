# directory-validator

[![Package Version](https://img.shields.io/npm/v/directory-validator.svg)](https://www.npmjs.com/package/directory-validator)

CLI to validate that a directory matches a set of file and folder rules.

## Installation

Requires Node.js 26+.

```
$ npm install -g directory-validator
```

Or run it without installing: `npx directory-validator .`

## Usage

Generate a `.directoryvalidator.json` config:

```
$ directory-validator --init
```

Validate a directory:

```
$ directory-validator .
```

The process exits with code `0` when the directory is valid and `1` when validation fails, the target is missing or not a directory, an option has an empty value, the configuration is invalid, or the configuration file was not found.

### CLI Options

| Option                       | Description                                                                                    |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| `<dirPath>`                  | Directory to validate (needed unless using `--init`)                                           |
| `-i, --init`                 | Create a `.directoryvalidator.json` file in the current directory (overwrites an existing one) |
| `-p, --print`                | Print the validated directory structure                                                        |
| `-f, --ignore-files <files>` | Ignore files by glob, eg: `-f "*.js"`                                                          |
| `-d, --ignore-dirs <dirs>`   | Ignore directories by glob, eg: `-d "**/tests"`                                                |
| `-g, --gitignore`            | Respect `.gitignore` files                                                                     |
| `-c, --config-file <path>`   | Path to the configuration file                                                                 |
| `-V, --version`              | Print the version                                                                              |
| `-h, --help`                 | Show help                                                                                      |

## Configuration

`--init` writes a `.directoryvalidator.json` like this:

```json
{
  "ignoreFiles": [".gitignore", ".directoryvalidator.json"],
  "ignoreDirs": ["node_modules", ".git"],
  "useGitIgnore": true,
  "commonRules": {
    "rule_indexfile": {
      "type": "file",
      "name": "index.js"
    }
  },
  "rules": [
    {
      "type": "file",
      "name": "package.json"
    },
    {
      "type": "common",
      "key": "rule_indexfile"
    },
    {
      "type": "directory",
      "name": "src",
      "isOptional": true,
      "rules": [
        {
          "type": "common",
          "key": "rule_indexfile"
        }
      ]
    }
  ]
}
```

If `-c` / `--config-file` is omitted, the tool looks for `.directoryvalidator.json` in the target directory, then in each parent directory up to the home directory (or the filesystem root, if outside of it).

### Rules

`rules` is an array of file, directory, or common rules. Every file and directory must match at least one rule. If several rules match the same path, they all pass.

- If the top-level `rules` is empty, everything is allowed.
- Directories with only ignored contents don't need to match a rule.
- Symlinks are followed. Broken ones count as files, the ones whose target can't be read count as unreadable directories, and the ones that point to a parent directory count as empty directories.
- Validation fails if a directory can't be read, unless it's ignored.

#### File

- `type` (required): `"file"`
- `name` (required): matcher for the file name (see [Name patterns](#name-patterns))
- `extension` (optional): extension without the dot. If set, `name` is matched against the name **without** the extension (`logo` for `logo.png`). If omitted, `name` is matched against the full filename.
- `isOptional` (optional, default `false`): allow the file to be absent

#### Directory

- `type` (required): `"directory"`
- `name` (required): same matchers as file names
- `isOptional` (optional, default `false`): allow the directory to be absent
- `isRecursive` (optional, default `false`): apply this directory's `rules` to nested directories that also match `name`
- `rules` (optional): nested file and directory rules. If empty or omitted, any contents are allowed.

With `isRecursive`, both `src/index.js` and `src/src/index.js` pass:

```json
{
  "type": "directory",
  "name": "src",
  "isRecursive": true,
  "rules": [{ "type": "file", "name": "index.js" }]
}
```

#### Common

Reusable file or directory rules, defined in `commonRules`. Keys must start with `rule_`.

- `type` (required): `"common"`
- `key` (required): a key in `commonRules`
- `isOptional` (optional, default `false`): allow the referenced rule to be absent. Ignored if the rule in `commonRules` sets its own `isOptional`.

### Name patterns

`name` (and `extension`) can be a string or a RegExp. In JSON, wrap a RegExp in `/.../`. It can match any part of the name, so use `^` and `$` to match all of it.

Special string tokens, which can be combined: `[camelCase]`, `[UPPERCASE]` (words can be separated with `_`), `[dash-case]`, `[snake_case]`, `*`.

```jsonc
"package.json"
"[snake_case]"
"[camelCase].js"
".[UPPERCASE]"
".[dash-case].jpg"
"*.png"
"*.test.*"
"/^index\\.(js|ts)$/"
```

`extension` examples: `"js"`, `"png"`, `"/^(png|jpg|gif)$/"`.

For example, `{ "name": "index.js", "type": "file" }` and `{ "name": "[camelCase].js", "type": "file" }` both match `index.js`.

### Ignoring files and directories

`ignoreFiles` and `ignoreDirs` take glob strings:

```json
{
  "ignoreFiles": [".gitignore", "**/*.test.js", ".*"],
  "ignoreDirs": ["node_modules", ".git", "src/**/tests"]
}
```

`*` and `**` don't match names that start with a dot, so `**/node_modules` doesn't match `.config/node_modules`. Write the dot in the glob to match it: `.config/node_modules`, or `**/.*/node_modules` for any directory that starts with a dot.

Globs can also be passed on the CLI with `-f` / `-d`. They replace the config's `ignoreFiles` / `ignoreDirs` instead of adding to them.

When `useGitIgnore` is `true` (or `-g` is passed), `.gitignore` rules at or below the target directory are applied: matching files are skipped and matching directories are not traversed. Like in git, upper and lower case only match each other if the disk doesn't tell them apart (e.g. the default on macOS). If omitted, it is `false`; the config created by `--init` sets it to `true`.

## Publishing

From an up-to-date `main` with no uncommitted changes:

```sh
pnpm run release # or pnpm run release <patch|minor|major>
```

It suggests a version from the commits since the last tag (`!` is major, `feat` is minor, anything else is patch), previews the npm package and the GitHub release, and asks for confirmation. Then it updates `package.json`, creates the `v*` tag and pushes both.

Pushing the tag publishes the package to npm through GitHub Actions, then creates a GitHub release with notes from the breaking (e.g. `fix!: ...`), `feat` and `fix` commits.
