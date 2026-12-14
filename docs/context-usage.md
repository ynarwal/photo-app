# Why sessions in this repo fill their context so fast

Every session starts with about 44k tokens already used before the first prompt. After that, the main thread does a lot of reading and writing itself. Big source files and DESIGN.md get read whole, generated scripts get written inline, and `gh` output is unfiltered. A median session reaches 79k tokens after about 19 model calls (roughly 2k tokens per call). A quarter of sessions pass 150k.

These numbers come from the 40 most recent transcripts in `~/.claude/projects/-Users-yashnarwal-projects-photo-app/` (December 2026), not counting the session that wrote this. Context size is the API's input plus cache tokens on each call. Advisor calls are left out because they report the whole transcript a second time. That is quota, not context.

## The fixed cost before you type anything

Measured on a session with nothing extra loaded (34.5k tokens, about 2.9 characters per token):

- Tool schemas: about 10k tokens. The largest are ScheduleWakeup, AskUserQuestion, Agent and Bash. In 62 of the 70 earlier transcripts the `claude-artifacts` MCP server added 7 more tools, about 6.5k tokens. In a few others the built-in `Artifact` tool added about 10k. No transcript in this repo ever calls either.
- Skill listing: about 8k tokens. It has around 30 skills, and most have nothing to do with this repo: docx, pptx, xlsx, pdf, Android and iPhone widgets, morning brief, Google Workspace, YouTube lesson, dataviz.
- Instructions: about 6k tokens. The global `~/.claude/CLAUDE.md` is 10.8k characters and this repo's CLAUDE.md is 5.5k. Global sections about work repos and diagrams load here even though they don't apply.
- Built-in system prompt: about 4k tokens.
- Smaller items, about 4k tokens in total: the agent listing, git status, auto mode rules, deferred tool names and Chrome MCP instructions. Git status is longer than it should be because it lists the 63 locally deleted impeccable skill files.

## What grows it during a session

About 28% of growth can't be traced to anything in the transcripts. The main reason is that the characters-per-token ratio is an estimate and code tokenizes unevenly. Thinking text isn't stored either, but it only adds about 150 tokens per call. The rest breaks down as follows, biggest first.

The main thread writes big things itself. Tool call inputs stay in context, and they are about 22% of visible growth. Write calls average 22k characters. Examples are scripts that file issues (67k, 57k and 48k characters), a YouTube lesson page (51k), an HTML mock (24k) and `src/pages/landing.ts`, written twice for 64k in total. There were also 124 inline `python3 - <<EOF` scripts that rewrite files, 192k characters in all.

Big source files get read whole or in large slices. Between them, `sed`, `cat` and `Read` are about 24% of visible growth. Several files are very large: `src/host.tsx` (69k characters), `src/pages/styles.ts` (70k), `src/client/guest.ts` (61k), `src/client/viewer.ts` (45k), `src/photos.ts` (36k) and `src/event-page.tsx` (35k). Some single reads were huge. `Read styles.ts` returned 51k characters, `sed -n 330,800p src/host.tsx` returned 24k and `cat src/photos.ts` returned 20k. One session read `event-page.tsx` in three slices of about 22k each.

Many sessions start by reading PRODUCT.md and DESIGN.md together. `cat PRODUCT.md && cat DESIGN.md` costs about 27k characters (9k tokens) and shows up in 22 of 40 sessions. DESIGN.md alone is 21k characters.

Design skill reference files add a lot when they're used. Over 18 sessions, these reads totalled 487k characters, about 9k tokens per session. Single files ran large: impeccable's `new-work.md` is 36k and `critique.md` is 31k. The design-taste-frontend skill, since removed, had a 32k `SKILL.md` and reference files of 25k to 26k.

`grep` is 9% of visible growth, mostly broad searches across `src/`. Two lines are a latent risk that hasn't fired yet: `src/icons.ts` has a 48k-character line and `src/fonts.ts` has a 30k-character line. One `grep -rn` hit on either would add 7k to 12k tokens.

`gh` and `git` are about 6% and 5%. Each `gh` call is small (1k to 2.5k characters), but sessions poll a lot: `gh pr list` ran 102 times over 40 sessions for 154k characters, and `gh issue list`, `gh pr view`, `gh issue view` and `gh run view` added another 300k. Most `git` output is full diffs.

Screenshots from Chrome come to about 5%, and pasted images and subagent reports make up a smaller share. One subagent hand-back was 16k characters. The four refactor subagents in another session came back at about 1k each, which is the pattern to copy.

Session length multiplies all of this. The two biggest sessions ran 161 and 539 model calls and peaked at 362k and 366k tokens. Five of the 40 hit compaction.

## What to change

These are settings outside the repo:

- Turn off the `claude-artifacts` MCP server for this project with `/mcp`. That saves about 6.5k tokens per session. I haven't confirmed how to remove the built-in `Artifact` tool. A bare `Artifact` entry in `permissions.deny` might do it, but that's a guess.
- Turn off the account-level skills you don't use for coding (docx, pptx, xlsx, widgets, morning). That could save several thousand tokens. They come from your claude.ai account, so the switch is probably in claude.ai settings rather than Claude Code. I haven't checked.
- Move the work-repo and diagrams sections of the global CLAUDE.md somewhere that only loads where they apply. Rules files under `~/.claude/rules/` may support path scoping, but I haven't checked. The saving is only a few hundred tokens.
- Run `/clear` between tasks. At 2k tokens per call, about 50 calls take a fresh session from 44k to 150k.

These are rules for this repo's CLAUDE.md:

- Read DESIGN.md by section. Use `grep -n '^#' DESIGN.md` to find the section, then `sed -n` to read only it. PRODUCT.md is small enough to read whole.
- For files over about 500 lines, find the spot with `grep -n` and then read at most about 80 lines around it.
- Hand multi-file edits and generated artifacts (issue-filing scripts, mocks, rewrites of whole files) to a subagent that returns a short report. Use `Edit` for small changes instead of whole-file python rewrites.
- Poll pull requests less often, or wait with a Monitor loop that only reports when something changes. When you do list them, `gh pr list --json number,title,state --limit 20` keeps it short.
- Run `git diff --stat` before a full diff, and then diff only the files you need.
- With the design skills, load only the reference file the task needs.

Splitting `host.tsx`, `styles.ts` and `guest.ts` into smaller files would also make each read cheaper. That's a refactor, though, not a config change.
