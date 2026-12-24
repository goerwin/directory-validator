#!/bin/sh
# Previews a release and, once confirmed, tags and pushes it (see release.yml)
set -e

fail() {
  echo "Error: $1" >&2
  exit 1
}

cd "$(dirname "$0")/.."

[ "$(git branch --show-current)" = main ] || fail "switch to main first"
[ -z "$(git status --porcelain)" ] || fail "commit or stash your changes first"
git fetch --quiet --tags origin main
git merge-base --is-ancestor FETCH_HEAD HEAD || fail "main is behind origin, pull first"

head=$(git rev-parse HEAD)
last_tag=$(git describe --tags --abbrev=0 --match 'v*')
commits=$(git log --format=%s "$last_tag..HEAD")
[ -n "$commits" ] || fail "there are no commits since $last_tag"

if echo "$commits" | grep -qE '^[a-z]+(\(.+\))?!:'; then
  suggested=major
elif echo "$commits" | grep -qE '^feat(\(.+\))?:'; then
  suggested=minor
else
  suggested=patch
fi

bump=${1:-$suggested}
case $bump in
  patch | minor | major) ;;
  *) fail "usage: pnpm run release [patch|minor|major]" ;;
esac

# Preview: run the commands of release.yml on a temporary clone
tmp=$(mktemp -d)
releasing=

cleanup() {
  rm -rf "$tmp"
  [ -n "$releasing" ] || return 0
  # The push failed: undo the version commit and tag so it can run again
  git tag -d "$version" > /dev/null 2>&1 || true
  git reset --quiet --keep "$head"
  echo "Error: pushing $version failed, the local version commit and tag were undone. Run it again" >&2
}
trap cleanup EXIT
trap 'exit 1' INT TERM

git clone --quiet . "$tmp/repo"
git -C "$tmp/repo" remote set-url origin "$(git config --get remote.origin.url)"

(
  cd "$tmp/repo"
  npm version "$bump" --ignore-scripts > "$tmp/version"
  pnpm install --frozen-lockfile --prefer-offline --silent
  pnpm run build > /dev/null

  printf '\n=== npm package ===\n\n'
  npm publish --dry-run --ignore-scripts 2>&1

  printf '\n=== GitHub release ===\n'
  # --no-contributors: finding the authors would send their emails to GitHub
  changelogithub=$(grep -o 'changelogithub@[0-9.]*' .github/workflows/release.yml)
  npx --yes "$changelogithub" --dry --no-contributors 2> "$tmp/errors" || {
    cat "$tmp/errors" >&2
    exit 1
  }
)

version=$(cat "$tmp/version")
printf '\nSuggested: %s. Selected: %s (%s -> %s)\n' "$suggested" "$bump" "$last_tag" "$version"
printf 'Push %s and publish it to npm and GitHub? [y/N] ' "$version"
read -r answer || true
case $answer in
  y | Y | yes) ;;
  *) echo "Cancelled, nothing was changed"; exit 0 ;;
esac

[ "$(git rev-parse HEAD)" = "$head" ] || fail "main changed after the preview, run it again"
releasing=1
npm version "$bump" --ignore-scripts > /dev/null
git push --atomic origin main "$version"
releasing=
echo "Pushed $version, the release workflow will publish it"
