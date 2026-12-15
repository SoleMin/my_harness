---
name: safe-cleanup
description: Delete folders, files, worktrees or branches safely — list candidates by state, get the user's confirmation, back up, then delete. Use for "뒷정리", "필요없는 폴더 지워줘", "정리해줘", or /safe-cleanup.
---

# /safe-cleanup — list → confirm → back up → delete

## 1. Find candidates (read only)

- Never open large files. Look at names, sizes, dates and git state only.
- Sort git folders by state:
  - A safe: no local changes, HEAD is on a remote branch (`git branch -r --contains HEAD`)
  - B uncommitted changes (`git status --porcelain`)
  - C commits that exist on no remote branch
  - D plain (non-git) folders and files
- Tell worktrees from clones (`.git` is a file in a worktree; `git worktree list`).

## 2. Confirm

Show the table and ask for the scope ("A only", "all", ...). Delete nothing
before the user answers.

## 3. Back up (after confirmation, before deleting)

- One folder: `<parent>/_cleanup-backup-<MMDD>/`
- B: `git diff HEAD > <name>.patch`, `git rev-parse HEAD > <name>.head`,
  untracked files into `<name>-untracked.tgz`
- C: create a local branch `backup/<name>` in the owning repo
- Documents you are unsure about: move them into the backup folder instead of deleting.

## 4. Delete

- Worktrees: `git --git-dir=<common git dir> worktree remove -f -f <path>`
  (deleting only the folder leaves the registration; then `git worktree prune`).
- In `rm -rf` with variables, write `"${P:?}/${d:?}"`.
- Finish by listing what is left, and report the backup folder's path and
  size. Deleting the backup is a separate question.
