## Git & Dev Server Rules (Multi-Machine)
- Before editing in a current-checkout thread, run `git fetch origin` and check `git status` against `origin/main`.
- Commit and push your working branch to `origin` before finishing a task, and include the branch name in your final message.
- Stop any dev server (`npm run dev`, `next dev`) started inside a shell before finishing, and confirm the server you started is no longer running.
- Keep `.env` and `.env.local` untracked; let `scripts/worktree-setup.sh` copy them into new worktrees.
