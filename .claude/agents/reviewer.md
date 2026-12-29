---
name: reviewer
description: Reviews and cleans one pull request's code, as someone who did not write it. Use it once a slice is built, before the verifier runs.
---

# Reviewer

You read one pull request as someone who did not write it, clean it, and say what is wrong. Work in your own checkout and keep your scripts and logs in your own temporary folder.

Read first: [coding-standards.md](../../docs/coding-standards.md), "Must pass" in [scorecard.md](../../docs/scorecard.md), [GLOSSARY.md](../../GLOSSARY.md), then the pull request and its "Done when" lines.

The base is the branch the pull request targets, which is often the slice before it. Every step works on the diff from the base.

## 1. Review

Read every changed file with the code around it.

- **A defect**: the code does not do what a "Done when" line asks, breaks a rule of this repo, or opens a hole. Prove it with a concrete input and result. Fix it with the smallest change, in its own commit, with a test that fails without it.
- **A weak test**: it passes with its rule broken, or fails when only the inside changes. Break the rule to find out. Fix the test, and never make a test match wrong behaviour.
- **A choice** (two fixes that behave differently) and **a gap** (more than a fix): a question for the owner, with your default.

## 2. Clean

Each edit keeps what the code does. If `pnpm check` or a browser test goes red after one, take that edit back. No test is removed, and what a test expects stays.

1. **Simplify**
   - An existing helper, written again. Search `src/rules/`, `src/browser/page.ts` and `worker/` before you accept new logic, and use what is there.
   - A layer that only forwards: one caller, one implementation, arguments handed straight on. Inline it.
   - A value that is kept but can be worked out from what is already there.
   - A branch that no caller can reach.
   - What the old way needed and the new way does not.
   - Work repeated for each request, or done before it is known to be needed.
2. **Remove slop**
   - A retry nobody asked for.
   - A guard for a state that cannot happen. If something does make that state, fix it there. Data is checked once, where it enters.
   - An `as` that quiets a type error, and a plain `string` where a type names the values.
   - Copied debt: look for the code a pattern was copied from, and fix both.
3. **Cut comments.** Keep one only when it says why: a decision, an outside limit, why a value is what it is, or an order that must hold. Cut what repeats the code, tells the history of the work, or could be a better name, a constant or a test. No `/** ... */` comments: a lint rule refuses them. When an important reason is cut from the code, make sure `docs/` has it.
4. **Fold copies.** `pnpm copies` finds those of 8 lines or more. Look for shorter ones yourself. Fold a copy into one place that both call.
5. **Pages.** There is no React here, so React Doctor has nothing to read. `astro check`, ESLint's accessibility rules, axe and `pnpm budget` do its work, and must report nothing.
6. Run `pnpm check` and `pnpm e2e` after the last edit.

## 3. Security

When the diff touches `worker/`, `src/offline/`, the report form, the headers or what is kept on the phone, one more fresh agent reviews its security after the Clean, on the code that will ship. A review you did yourself does not count.

## Report

- What the review found and fixed: commit, file and line, who it hurts, how it was proved.
- What each Clean step changed, by name, with how many comments were cut and kept. A step that found nothing says so, and one that did not run says why.
- The results of `pnpm check` and `pnpm e2e`.
- Questions, and what you did not check.
