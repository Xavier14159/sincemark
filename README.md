# SinceMark

**Review changes since you asked Claude Code to help, even when you started with uncommitted edits.**

[Português brasileiro](README.pt-BR.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

You change a price calculation and stage it. You add a comment in the same file. Then you ask Claude to handle item quantities. Which lines changed during that last step?

Run `/sincemark:start cart` before the request and `/sincemark:review cart` afterwards. The earlier edits are already in the baseline. The comment may appear as context, but only the quantity change gets a plus or minus.

```diff
 // Prices are integer cents.
 export function total(items) {
-  return items.reduce((sum, item) => sum + item.price, 0)
+  return items.reduce((sum, item) => sum + item.price * (item.quantity ?? 1), 0)
 }
```

SinceMark compares two points in time. Manual edits, formatters, other agents and branch changes all count. It cannot identify authors or recover intermediate edits that were undone.

## Try the offline demo

Use **Node.js 20+** and **Git 2.30+** on PATH. Run from this checkout. No package installation, build, API key or Claude account is needed for the CLI.

```sh
node examples/demo.mjs
```

Open the resulting `review.html`. Filter by file name or status, jump to a hunk, wrap long lines or collapse files. The demo uses a throwaway Git repository and refuses to replace an existing report.

## Load in Claude Code

From the working tree you want to review, point Claude Code at the extracted or cloned SinceMark directory. Keep that directory outside the tree under review.

```sh
claude --plugin-dir "/absolute/path/to/sincemark"
```

| Command in Claude Code | Effect |
| --- | --- |
| `/sincemark:start cart` | Save the files as they are now. An existing mark is preserved. |
| `/sincemark:review cart` | Show paths and counts. The skill asks before reading a patch into the conversation. |
| `/sincemark:forget cart` | Remove just the saved baseline. Working files stay in place. |

These skills are invoked manually. Omit the name for `default`. Names are case-sensitive, 1–64 ASCII letters, numbers, underscores, dots or hyphens, starting with a letter or number.

For a persistent local installation, run `claude plugin marketplace add "/absolute/path/to/sincemark"` and then `claude plugin install sincemark@sincemark-local`. See [Claude Code plugin documentation](https://code.claude.com/docs/en/plugins).

## Use the CLI in any Git working tree

Pass the absolute path to `bin/sincemark.mjs` to Node, or run `npm link` once in this checkout for the optional `sincemark` command below. This project has no runtime dependencies.

```sh
sincemark start cart
# Make changes in your editor, with Claude, or from a terminal.
sincemark status cart
sincemark status cart --json
sincemark diff cart --output ../cart.patch
sincemark report cart --output ../cart.html
sincemark forget cart
```

- `status --json` emits `name`, `startedAt`, `skipped` and `files`. Each file has `path`, `status`, `additions`, `deletions` and `binary`. Binary line counts are zero.
- `diff` writes a binary-capable Git patch to stdout by default. Prefer `--output` outside the repository. Shell redirection inside it can create a new file before the scan. Both export commands refuse overwrites.
- A successful comparison exits 0 even when changes exist. Errors exit 1. A skipped path is outside the comparison. A patch may contain partial work. Inspect it before use.
- No command reverts files, stages changes, changes HEAD, or commits in your project. The program reads working files, so staging alone doesn't appear as an edit.

## Storage and limits

Use a trusted repository on a local filesystem. Stop active writes during a scan. A scan is sequential and cannot guarantee a consistent view during concurrent writes.

| Boundary | Behavior |
| --- | --- |
| Scope | Git lists tracked files and non-ignored untracked files from the working tree root. A file newly visible after ignore rules change can appear as added. Renames appear as deletion plus addition. |
| Privacy | Compressed, **unencrypted** snapshots live under the worktree's Git directory in `sincemark-v1/` until forgotten. A temporary bare Git repo compares changed bytes and is cleaned up on normal exit. Crashes can leave temporary files. |
| Exclusions | Skips symlinks, special files, files over 2 MiB and common secret names such as `.env*` variants, `.npmrc`, `*.key` and `*.pem`. Git-ignored untracked paths and submodule contents are outside the scan. The skipped count covers explicit omissions, not every ignored path. |
| Limits | 20,000 candidate paths and 32 MiB of included bytes per scan. HTML reports cap diff sections at 50,000 lines. Paths must be UTF-8 without ASCII controls. Executable mode changes are compared on Unix. |
| Sharing | This CLI makes no network requests. Reports and patches can contain sensitive source, credentials under other names and unchanged context lines. Review before sharing. Data read by Claude Code is subject to your Claude settings. |

This is a review tool. Keep backups of important files. The filename exclusions are a convenience and cannot detect all secrets.

## Development

Run `node --test` for disposable Git integration tests and static plugin checks. See [CONTRIBUTING.md](CONTRIBUTING.md) for the manual Claude Code smoke test. SinceMark is an independent project.
