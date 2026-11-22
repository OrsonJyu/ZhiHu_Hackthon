#!/usr/bin/env python3
"""Release a new version: bump it from the commits since the last tag.

Managed by project-standards; run `project_standard.py update` rather than
editing a project's copy. For projects with the `software` module.

The bump follows the commit types the standard uses:
  breaking change (`type!:` or `BREAKING CHANGE` in the body)  -> major
  any `feat:`                                                  -> minor
  anything else                                                -> patch

One run updates VERSION and any other version files, writes the CHANGELOG
entry, commits `chore: release vX.Y.Z`, tags it, pushes branch and tag, then
runs the project's `release_command` if .project-standard.json sets one.

Release notes come from a `## 未发布` (or `## Unreleased`) section of
CHANGELOG.md when it has content; otherwise from the commit subjects.

  python3 scripts/release.py              release
  python3 scripts/release.py --dry-run    show what would happen
  python3 scripts/release.py --tag-current  mark the current VERSION as
                                          released when no tag exists yet
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CONFIG = '.project-standard.json'
# Version files picked up when present, besides VERSION itself.
KNOWN_FILES = ['.claude-plugin/plugin.json', 'package.json']
SUBJECT = re.compile(r'^(\w+)(?:\([^)]*\))?(!)?:\s*(.+)$')
PENDING = re.compile(r'^## (?:未发布|Unreleased)\s*$', re.M)
RELEASE_SUBJECT = re.compile(r'^chore: release v\d+\.\d+\.\d+$')


class Refused(Exception):
    pass


def git(*args: str, check: bool = True) -> str:
    result = subprocess.run(['git', '-c', 'core.quotePath=false', *args], cwd=ROOT,
                            capture_output=True, text=True, encoding='utf-8', errors='replace')
    if check and result.returncode != 0:
        raise Refused(f'git {" ".join(args)} failed: {result.stderr.strip()}')
    return result.stdout if result.returncode == 0 else ''


def read_config() -> dict:
    try:
        config = json.loads((ROOT / CONFIG).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    return config if isinstance(config, dict) else {}


def last_tag() -> str:
    return git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*.[0-9]*.[0-9]*', check=False).strip()


def commits_since(tag: str) -> list[tuple[str, str]]:
    """(subject, body) of each commit after tag, oldest first, skipping releases."""
    span = f'{tag}..HEAD' if tag else 'HEAD'
    raw = git('log', '--reverse', '--format=%s%x00%b%x1e', span)
    found = []
    for record in raw.split('\x1e'):
        subject, _, body = record.strip('\n').partition('\x00')
        if subject and not RELEASE_SUBJECT.match(subject):
            found.append((subject, body))
    return found


def bump_kind(commits: list[tuple[str, str]]) -> str:
    kind = 'patch'
    for subject, body in commits:
        match = SUBJECT.match(subject)
        if (match and match.group(2)) or 'BREAKING CHANGE' in body:
            return 'major'
        if match and match.group(1) == 'feat':
            kind = 'minor'
    return kind


def bumped(version: str, kind: str) -> str:
    major, minor, patch = (int(part) for part in version.split('.'))
    if kind == 'major':
        return f'{major + 1}.0.0'
    if kind == 'minor':
        return f'{major}.{minor + 1}.0'
    return f'{major}.{minor}.{patch + 1}'


def version_files() -> list[str]:
    listed = read_config().get('version_files')
    if isinstance(listed, list):
        return [str(name) for name in listed]
    return [name for name in KNOWN_FILES if (ROOT / name).is_file()]


def set_version(name: str, old: str, new: str) -> None:
    path = ROOT / name
    text = path.read_text(encoding='utf-8')
    # Replace only the value, so the file keeps its own formatting.
    pattern = re.compile(r'("version"\s*:\s*")' + re.escape(old) + '"')
    if not pattern.search(text):
        raise Refused(f'{name} does not hold "version": "{old}".')
    path.write_text(pattern.sub(lambda match: match.group(1) + new + '"', text, count=1), encoding='utf-8')


def changelog_entry(text: str, version: str, commits: list[tuple[str, str]], today: str) -> str:
    heading = f'## {version} - {today}'
    pending = PENDING.search(text)
    if pending:
        following = re.search(r'^## ', text[pending.end():], re.M)
        end = pending.end() + following.start() if following else len(text)
        notes = text[pending.end():end].strip()
        if notes:
            return text[:pending.start()] + heading + '\n\n' + notes + '\n\n' + text[end:].lstrip('\n')
        text = text[:pending.start()] + text[end:].lstrip('\n')
    notes = '\n'.join(f'- {subject}' for subject, _ in commits)
    entry = heading + '\n\n' + notes + '\n\n'
    first = re.search(r'^## ', text, re.M)
    if first:
        return text[:first.start()] + entry + text[first.start():]
    return text.rstrip('\n') + '\n\n' + entry


def check_ready(push: bool) -> None:
    if not (ROOT / 'VERSION').is_file() or not (ROOT / 'CHANGELOG.md').is_file():
        raise Refused('Releases need VERSION and CHANGELOG.md (the software module).')
    if git('status', '--porcelain', '--untracked-files=no').strip():
        raise Refused('Commit or stash the tracked changes first.')
    if push:
        if not git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}', check=False).strip():
            raise Refused('This branch has no upstream; push it once, or use --no-push.')
        git('fetch', '--quiet', '--tags')
        behind = git('rev-list', '--count', 'HEAD..@{u}').strip()
        if behind != '0':
            raise Refused(f'The remote branch is {behind} commit(s) ahead; pull and rebase first.')


def publish(version: str, push: bool) -> None:
    tag = f'v{version}'
    git('tag', '-a', tag, '-m', tag)
    if push:
        git('push', '--quiet')
        git('push', '--quiet', 'origin', tag)
    command = read_config().get('release_command')
    if command:
        print(f'Running release_command: {command}')
        if subprocess.run(command, shell=True, cwd=ROOT).returncode != 0:
            raise Refused(f'release_command failed; {tag} is already tagged' + (' and pushed.' if push else '.'))


def run(args: argparse.Namespace) -> int:
    push = not args.no_push
    check_ready(push and not args.dry_run)
    current = (ROOT / 'VERSION').read_text(encoding='utf-8').strip()
    if not re.fullmatch(r'\d+\.\d+\.\d+', current):
        raise Refused(f'VERSION must use X.Y.Z, not {current!r}.')
    tag = last_tag()
    if args.tag_current:
        if tag:
            raise Refused(f'{tag} already exists; --tag-current is only for a first release.')
        print(f'Tag the current VERSION {current} as v{current}.')
        if not args.dry_run:
            publish(current, push)
        return 0
    if not tag:
        raise Refused(f'No release tag yet. Run --tag-current to mark VERSION {current} as released.')
    commits = commits_since(tag)
    if not commits:
        print(f'Nothing to release: no commits since {tag}.')
        return 0
    kind = bump_kind(commits)
    new = bumped(current, kind)
    files = version_files()
    print(f'{tag} -> v{new} ({kind}, {len(commits)} commit(s)); version files: VERSION'
          + ''.join(', ' + name for name in files))
    if args.dry_run:
        return 0
    for name in files:
        set_version(name, current, new)
    (ROOT / 'VERSION').write_text(new + '\n', encoding='utf-8')
    changelog = ROOT / 'CHANGELOG.md'
    today = dt.date.today().isoformat()
    changelog.write_text(changelog_entry(changelog.read_text(encoding='utf-8'), new, commits, today),
                         encoding='utf-8')
    git('add', 'VERSION', 'CHANGELOG.md', *files)
    git('commit', '--quiet', '-m', f'chore: release v{new}')
    publish(new, push)
    print(f'Released v{new}' + (' and pushed.' if push else ' (not pushed).'))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--dry-run', action='store_true', help='Show the plan without changing anything.')
    parser.add_argument('--no-push', action='store_true', help='Commit and tag locally only.')
    parser.add_argument('--tag-current', action='store_true', help='Tag the current VERSION as the first release.')
    args = parser.parse_args()
    try:
        return run(args)
    except Refused as exc:
        print(f'Not released: {exc}')
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
