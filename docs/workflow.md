# How we build

[plan.md](plan.md) has the order of work. Each row there is a slice: the smallest change that lets someone do something new.

## Size the work first

| Size                    | What to do                                  |
| ----------------------- | ------------------------------------------- |
| No real choice in it    | Just do it                                  |
| A fix or a small change | Agree the change in a few lines, then build |
| A slice                 | All the steps below                         |

## A slice

1. **Agree.** An issue says who it is for, what changes and what is left out. It has at most four "Done when" lines, each of which someone could check.
2. **Draft the screen**, if it has one that is not designed yet. Rough drafts first, then pick.
3. **Test the rule first.** Write the failing test in `src/rules/`, then the code.
4. **Build through every layer**, thinnest version first: rule, API, page.
5. **Check.** Run `pnpm check`, then `pnpm e2e` once it exists. Look at the screen at 360px and 1280px, by keyboard, and with JavaScript off.
6. **Review once**, by someone who did not write it. They read the change against the "Done when" lines and [coding-standards.md](coding-standards.md).
7. **Open one pull request into `main`.** [CONTRIBUTING.md](../CONTRIBUTING.md) has the format. Say what was not checked.
8. **Score**, when the change touches a page. The [scorecard](scorecard.md) must not go down.

One slice is open at a time, on its own branch from `main`. Do not stack branches.

## Who decides

- Only the project owner merges, deploys, changes the live database, or loosens a check or budget.
- Work that needs a secret, a payment or a live change waits for them. Everything else keeps moving.
- A pushed branch is not rewritten. Merge `main` into it.

## When something goes wrong

Fix it, then ask what would have caught it. Add that lint rule or test in the same pull request. Write a new paragraph only when no tool can catch it.
