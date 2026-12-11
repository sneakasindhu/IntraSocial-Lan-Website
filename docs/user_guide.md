# Authentication Guide

## Sign in

Choose Employee, HR, or Admin, then enter the email and password provisioned for that role. The selected role is checked against the database account; it is not an authorization setting supplied by the browser. Sessions use an HTTP-only, eight-hour JWT cookie. Signing out clears that cookie.

## Employee registration

Employees can register with their name, employee ID, work email, and a password of at least 12 characters containing uppercase, lowercase, and numeric characters. Department and job title are optional. A new account remains pending until an administrator approves it. HR and Admin accounts are provisioned by the system operator, not through public registration.

## Forgot/reset password

Request a reset using the account email. If SMTP is configured, follow the emailed link. For local-only testing without SMTP, set `RESET_LINKS_IN_RESPONSE=true` and submit from `localhost`; the development reset link is not disclosed to LAN clients. Reset links expire after 30 minutes and are single-use. After resetting, sign in again with the new password.
