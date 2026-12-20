# 045. Session expiration and shared-computer logout

## Status

Accepted.

## Context

CodeRunner runs on shared team computers and on a desktop launcher. A long-lived
browser or desktop sign-in could allow the next user to access a previous
student's workspace.

## Decision

- Logout deletes the Better Auth session and all browser local/session storage,
  then returns to login. On the desktop, logout also removes the encrypted
  central launch grant and reopens central sign-in.
- Browser sessions have a 30-minute idle timeout and an 8-hour absolute timeout.
  Pointer, keyboard, and touch activity extends only the idle deadline; project
  files are outside the session policy and are not deleted.
- Desktop launch grants use the same 8-hour absolute lifetime and 30-minute
  central-activity timeout. The desktop cache is OS-encrypted and is cleared on
  logout or expiry.
- The previous 14-day Better Auth sliding expiry is replaced with the explicit
  policy above.
