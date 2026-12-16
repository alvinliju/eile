---
name: writing-commit-messages
description: >-
  Writes Git commit messages for Eile. Activates when the user asks to
  write, draft, or create a commit message.
---

# Writing Commit Messages

Write commit messages that follow Eile's style (modeled on Ghostty).

## Format

```
<subsystem>: <summary>

<reference issues/PRs if any>

<long form description>
```

## Rules

### Subject line

- **Subsystem prefix**: Short, lowercase identifier derived from the
  changed paths (`backend`, `frontend`, `engine`, `dev`, `spec`, `docs`).
  Use nested prefixes when exclusive (e.g., `backend/auth`, `frontend/calendar`).
- **Summary**: Lowercase start, imperative mood, no trailing period.
  Keep the entire subject line under 60 characters.

### References

- List related GitHub issue/PR numbers on their own lines after a blank
  line (e.g. `#42`). Omit this section completely if there are none.

### Body

- Explain **what changed**, **previous behavior**, and **why**.
- Plain prose, no bullet points, wrapped at ~72 characters.
- Direct and technical; skip filler phrases. A few short paragraphs max.

## Workflow

- Inspect `git diff` / `git diff --cached` before drafting.
- Identify the subsystem from the modified paths.
- Draft and apply the commit only when asked to commit.
- Never push the commit; leave that to the user.
