# 046. Problem reporting

## Status

Accepted.

## Decision

- The workspace menu opens a prefilled issue in BobcatRobotics/Classroom for
  the student to review and submit. Lesson and CodeRunner reports use distinct
  title prefixes. A lesson report includes the current catalog lesson ID when
  known.
- Reports include the runtime kind and the CodeRunner version when known.
  Desktop uses the launcher version; release control images embed their release
  tag. Other deployments can set `CODERUNNER_VERSION`, or report it as unknown.
- GitHub requires its own sign-in and issues are public. No project files,
  logs, or build reports are collected or uploaded by CodeRunner. There is no
  report queue, local backup, automatic sync, or automatic project-board
  assignment. Users may manually share materials after reviewing them.
