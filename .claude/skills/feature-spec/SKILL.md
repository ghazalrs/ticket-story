---
name: feature-spec
description: Start the next feature or roadmap phase. Picks the next item from the project's roadmap (or the one the user names), creates its branch, interviews the user with AskUserQuestion, then writes one dated spec file (requirements, plan and validation) under specs/. Run it manually at the start of each new feature.
disable-model-invocation: true
---

# Feature spec

Each feature starts with a short written spec, agreed with the user before any code is written. This skill does the setup: pick the feature, branch, ask the user the questions that matter, and write one file, `specs/YYYY-MM-DD-feature-name.md`.

The spec is the contract for the feature. Later, the implementation follows its Plan section, and the branch merges when its Validation section is all checked. So the spec should be concrete enough that someone else could implement and verify the feature without asking you anything.

## Steps

### 1. Pick the feature

- If the user passed a feature name, phase number, or description as an argument, use that.
- Otherwise, look for a roadmap (for example `specs/roadmap.md`, `ROADMAP.md`, or a roadmap section in the README) and take the first unchecked item (`- [ ]`).
- If there is no roadmap and no argument, ask the user what to spec.

Tell the user which feature you picked, in one line, quoting the roadmap item if there is one.

### 2. Make the branch

Check the working tree first, so you don't carry stray changes onto the new branch:

```bash
git status --short
git branch --show-current
```

If there are uncommitted changes, stop and ask the user what to do with them. Otherwise branch from an up-to-date default branch (usually `main` or `master`):

```bash
git switch <default> && git pull --ff-only
git switch -c <short-kebab-name>
```

Name the branch after the feature, e.g. `user-settings-page`, or `phase-3-user-settings` if the roadmap numbers its items. Follow the repo's existing branch naming if it has one. If the branch already exists, ask before reusing it.

### 3. Gather context

Read these before asking anything, so your questions are specific and your options are informed:

- The README, `CLAUDE.md`/`AGENTS.md`, and any mission, architecture, or tech-stack docs: the goals and conventions the feature should follow.
- Earlier spec files under `specs/`, if any: they show the expected format and tone, and what earlier features already decided.
- The code the feature will touch (data models, routes, components, tests).
- Documentation for any framework or library APIs the feature depends on, preferring the version actually installed in the project over what you remember.

### 4. Interview the user

Use the AskUserQuestion tool **before writing anything to disk**. The user wants to make the scope calls themselves rather than discover them in a finished spec, so this step is not optional.

Group the questions around the spec's three sections, so each answer clearly feeds one of them:

1. **Plan**: how to approach the work (e.g. ordering, which pieces to build first, any tooling or migration approach).
2. **Requirements**: scope and decisions (what's in and out, data shapes, naming, UX choices, edge cases).
3. **Validation**: how to know it's done (which tests, what manual checks, what counts as mergeable).

Ask only questions whose answers would change the spec. Put your recommended option first and mark it "(Recommended)", based on the project's goals, conventions, and earlier decisions. Skip anything with an obvious default and just record that default as a decision.

If the answers open up a new decision, ask a follow-up round before writing.

### 5. Write the spec

Create `specs/<today's date as YYYY-MM-DD>-<feature-name>.md`, where `feature-name` is a short kebab-case name for the feature (e.g. `user-settings-page`). It has three sections: Requirements, Plan and Validation. If earlier spec files exist, match their style.

````markdown
# Spec: <Feature name>

Branch: `<branch>`
Roadmap item: <roadmap text, if any>

## Requirements

### Context

<what exists today, which project goals or conventions apply, relevant docs, what later work will need from this feature>

### In scope

<bullets>

### Out of scope

<bullets, naming the later work that covers them where known>

### Decisions

| Decision | Choice | Reason |
| -------- | ------ | ------ |

## Plan

### 1. Prepare

1. Confirm the current branch is `<branch>` and the working tree is clean.
2. ...

### 2. <Group>

1. ...

## Validation

This feature can be merged into `<default branch>` once every item below is true.

### Automated checks (each must exit 0)

- [ ] <the project's lint, type-check, test, and build commands>

### Sanity checks

<e.g. break a test on purpose, confirm it fails, revert>

### Manual checks

<what to try by hand, if anything>

### Code review checklist

- [ ] ...
- [ ] Nothing out of scope was added.
````

**Plan:** keep task groups small and in build order. Include task groups for tests (unit, integration, or end-to-end, as fits the project), plus a final housekeeping group (docs, config, ticking the roadmap item if there is one).

**Validation:** every item should be checkable as true or false. Avoid vague items like "code is clean". Use the project's real commands (from its package manifest, Makefile, or CI config), not placeholders.

### 6. Wrap up

Tell the user the branch name and the path of the new spec file, with a two- or three-line summary of the key decisions. Don't commit unless the user asks, and don't start implementing: the user reviews the spec first.
