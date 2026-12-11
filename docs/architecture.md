# Architecture Overview

```mermaid
flowchart LR
	Browser[React + Vite browser] -->|HTTPS or trusted LAN HTTP, HttpOnly cookie| API[Express REST API]
	API --> Auth[Auth routes and middleware]
	API --> Dashboard[Role-aware dashboard overview]
	API --> People[Directory and Admin approvals]
	API --> Feed[Text posts, likes, comments, replies]
	Auth -->|Prepared SQL queries| DB[(MySQL 8)]
	Dashboard -->|Prepared count and profile queries| DB
	People -->|Prepared role-scoped queries| DB
	Feed -->|Prepared persistence queries| DB
	Auth -->|bcrypt password hashes| Users[users and employee_profiles]
	Auth -->|JWT session, 8 hour expiry| Browser
	Auth --> Reset[Single-use SHA-256 reset tokens]
	Reset -->|Optional SMTP| Mail[Organization mail relay]
```

The frontend talks to the REST API through a hostname-derived URL or `VITE_API_URL`. Authentication uses an HTTP-only cookie rather than browser storage. The API re-reads account status and role from MySQL on every protected request, so suspension and role changes take effect without waiting for token expiry. Admin, HR, and Employee role-session endpoints apply explicit role guards. Public registration creates only pending employee accounts. The dashboard overview endpoint returns role-scoped account counts and the signed-in user's profile from MySQL. The people API exposes active employee profiles to authenticated users and restricts pending registration approval to Admin. Social feed storage is defined by the additive `database/migrations/001_social_feed.sql` migration; apply it before using feed routes. Uploads, messaging, notifications, events, polls, and announcements are not implemented.

MySQL tables added for the authentication module are `roles`, `departments`, `users`, `employee_profiles`, `password_reset_tokens`, and `audit_logs`. All user-supplied values are passed as prepared statement parameters.
