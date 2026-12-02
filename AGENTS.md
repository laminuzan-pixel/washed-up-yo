<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Git: commit and push

- Commit straight to `main`. Don't create a branch unless the user asks for one.
- "Commit" means commit on `main`, then `git push origin main`. Always push right after committing; don't wait to be asked.
- Keep the repo's git identity (Adrian Luna, the email already in `git config user.email`) as the author, so commits show on the user's GitHub profile. Never change the author or committer.
