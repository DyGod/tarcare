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
5. **Check.** Run `pnpm check`, then `pnpm e2e`. GitHub runs only `pnpm check`, on each pull request. Look at the screen at 360px and 1280px, by keyboard, and with JavaScript off.
6. **Review and verify**, by two people or agents who did not build it. See [Who does what](#who-does-what).
7. **Open one pull request onto the branch before it.** The first one goes onto `dev`, which starts level with `main`. [CONTRIBUTING.md](../CONTRIBUTING.md) has the format. Say what was not checked.
8. **Score**, when the change touches a page. The [scorecard](scorecard.md) must not go down.

While the first version is being built, each slice has its own branch and stacks on the slice before it. The project owner tests https://dev.tarcare.com, then merges `dev` into `main`.

## Who does what

| Role         | Does                                                                                                                                 | May change code |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| Orchestrator | Writes the brief, checks that each finding is real, decides, opens the pull request, deploys to dev                                  | Small fixes     |
| Builder      | Builds the slice on its stacked branch until `pnpm check` and `pnpm e2e` pass                                                        | Yes             |
| Reviewer     | Finds and fixes defects, then cleans the code, as [reviewer.md](../.claude/agents/reviewer.md) says, without the builder's reasoning | Yes             |
| Verifier     | Uses the running site to prove each "Done when" line, at 360px and 1280px, by keyboard, offline and without JavaScript               | No              |

The reviewer fixes what is small and certain. A larger problem goes back to the builder, and only what changed is checked again. The verifier comes after the last change to the code. After two rounds, write what is still open in the pull request and carry on with the next slice, unless it breaks a "Must pass" line in the [scorecard](scorecard.md). Slices with map pins or HMO listings also get a data check against the source. The report form and the admin also get a security review.

## Running the loop

The orchestrator takes the first step in [plan.md](plan.md) that is not done, runs it through every role above, deploys it to dev, and starts the next one. It does not stop between steps to ask. It stops only when no step is left that it may do, or when every remaining step needs the owner.

- Agents run on Opus 5.6 with high effort. Each starts fresh and gets the brief, not the conversation.
- Only one agent changes the code at a time. Wait until the verifier is done before deploying again, because it tests the live dev site.
- Test from Pasig City Hall: 14.5605, 121.0765.
- Write what the next session must know into these docs. Nothing important lives only in a conversation.

## Who decides

- Only the project owner merges into `main`, deploys tarcare.com, changes its database, or loosens a check or budget.
- `pnpm deploy:dev` updates dev.tarcare.com and its own database. It needs no approval.
- Work that needs a secret, a payment or a live change waits for them. Everything else keeps moving.
- A pushed branch is not rewritten. Merge its base into it.

## When something goes wrong

Fix it, then ask what would have caught it. Add that lint rule or test in the same pull request. Write a new paragraph only when no tool can catch it.
