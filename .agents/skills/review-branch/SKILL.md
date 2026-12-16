---
name: review-branch
description: >-
  Performs a read-only code review of the current Git branch or working
  tree changes. Activates when the user asks to review a branch or diff.
---

# Branch Review

Inspect the changes in the current Git branch (or uncommitted diff).
Identify issues and suggest concrete improvements.

**ONLY CREATE A REVIEW SUMMARY. DO NOT WRITE OR EDIT ANY CODE.**

## Checklist

Analyze all changed files for:

- **Correctness & edge cases**: Civil date / timezone bugs, overlap
  checks, retention cutoff boundaries, null `end` handling.
- **Concurrency & integrity**: Account row locking (`lock_journal`),
  `If-Match` revision checks (`412`/`428`), safe account deletion races.
- **Security & privacy**: Origin checks, cookie flags, no echoing user
  dates in errors/logs, no third-party assets or telemetry.
- **Minimalism & style**: Unnecessary dependencies, dead code, bloat,
  consistency with existing files.
- **Test coverage**: Check whether changed behavior has automated tests
  and whether the code should be structured to be more testable.
- **Spec sync**: Verify whether `SPEC.md` needs an update for any API,
  schema, or product rule change.

Explain each finding clearly with file and line references, and end
with a brief, prioritized fix plan.
