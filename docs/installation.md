# IntraSocial Installation

## Prerequisites

- Node.js 20 LTS or newer and npm 10 or newer.
- MySQL 8.0 or newer running on the server computer.
- Devices connecting over the LAN must be able to reach TCP ports 5000 and 5173 on that computer.

## Configure MySQL

Create `.env` from `.env.example` and set a unique `DB_PASSWORD` before running the local setup script. The script prompts for the MySQL root password without echoing it, applies the existing schema, configures the application account from `.env` (including the `REFERENCES` privilege needed for foreign-key migrations), and verifies the six authentication tables. It does not drop existing tables or data.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend\scripts\setup-local-db.ps1
```

For connections from a different host, configure MySQL's bind address and grant access only to the server's trusted LAN subnet. Do not expose MySQL to the public internet.

The backend permits MySQL 8 public-key retrieval only when `DB_HOST` is a loopback address (`localhost`, `127.0.0.1`, or `::1`), for local password authentication. For a database on another host, configure TLS and a trusted server certificate instead.

## Configure the application

From the project root, copy `.env.example` to `.env`. Set a random `JWT_SECRET` of at least 32 characters, a strong database password containing 16-72 letters, numbers, underscores, or hyphens, and strong private passwords for all three seed accounts (`ADMIN_PASSWORD`, `HR_PASSWORD`, `EMPLOYEE_PASSWORD`). The values in `.env.example` are examples, not working credentials. Do not commit `.env` or paste its contents into chat.

Install dependencies and initialize role accounts:

```powershell
npm install
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend\scripts\setup-local-db.ps1
npm run migrate
npm run seed
npm run rotate-demo-passwords --workspace backend
```

The migration command applies additive feature schemas and records applied migration names. It does not drop existing tables or data. The seed command creates `admin`, `hr`, and `employee` roles, initial departments, and active accounts using the email/password values in `.env`. It does not change existing accounts. The selected login tab must match the account's database role. New employee registrations are saved as `pending` and cannot sign in until approved by an administrator.

## Run locally

```powershell
npm run dev
```

Open `http://localhost:5173`. The API health check is at `http://localhost:5000/api/health`. For a production frontend build, run `npm run build`.

## LAN access

1. Find the server computer's IPv4 address with `ipconfig`.
2. Set `LAN_ORIGINS` in `.env` to the exact frontend origin, such as `http://192.168.1.25:5173`. Keep the `CLIENT_ORIGIN` entry for local browser access. If using a fixed `VITE_API_URL`, set it to `http://192.168.1.25:5000/api`; otherwise the client builds the API hostname from the browser address automatically.
3. Restart `npm run dev`. Both Vite and Express bind to `0.0.0.0`; API URL selection uses the browser's current hostname, so the LAN IP is not embedded in source.
4. Allow inbound TCP 5173 and 5000 through Windows Defender Firewall on the private network profile only.
5. On another device on the same network, open `http://192.168.1.25:5173` using the server's actual IPv4 address.

For HTTP on a trusted LAN, keep `COOKIE_SECURE=false`. Use HTTPS and set `COOKIE_SECURE=true` when deploying behind TLS. Do not expose the development Vite server to untrusted networks.

## Password reset delivery

Configure the `SMTP_*` settings to deliver reset emails. Without SMTP, the API keeps the response generic and does not reveal reset links to LAN clients. For local-only testing, set `RESET_LINKS_IN_RESPONSE=true`; the link is returned only to requests from loopback (`localhost`). Production mode never reveals reset links and reports that delivery must be configured. Reset tokens expire after 30 minutes and are stored only as SHA-256 hashes.

## Test

Run the auth validation tests with `npm test`. To exercise all three seeded logins, set `AUTH_INTEGRATION=true` in the environment for the test process and ensure the three account values in `.env` are available to it; this integration test uses the configured MySQL database and verifies login, session lookup, role matching, and logout for each account.
