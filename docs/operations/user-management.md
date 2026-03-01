# User Management

This guide covers the full user account lifecycle in Mobi: first admin login, user registration, role management, and user deletion.

For initial deployment, see [Quick Start](../quickstart.md). For environment variable reference, see [Environment Variables](../environment-variables.md).

## First Admin Login

On first startup, Mobi automatically creates an admin account.

| Field | Value |
|-------|-------|
| Username | `admin` |
| Password | Value of `FIRST_ADMIN_PASSWORD` env var (default: `metrology123`) |

**Important:** Changing `FIRST_ADMIN_PASSWORD` after first startup does **not** update the existing password. The variable is only read once, at initial database seed. To change the admin password after that, use the admin UI or delete and recreate the account.

Change the default password before exposing Mobi to any network. See [Environment Variables](../environment-variables.md) for configuration.

## User Registration

Users register via the application UI or directly via the REST API.

**Registration endpoint:** `POST /api/v1/users/` — requires no authentication.

Anyone who can reach port 8000 can self-register as an operator.

```bash
curl -X POST http://localhost:8000/api/v1/users/ \
  -H "Content-Type: application/json" \
  -d '{"username": "jsmith", "password": "securepass123", "role": "operator"}'
```

> **Security:** Registration is open by default. In production, restrict network access to port 8000 to trusted users via firewall or reverse proxy. There is no built-in registration invite or approval flow.

## Roles

| Role | Permissions | When to Use |
|------|-------------|-------------|
| `admin` | Full access: manage users, change roles, delete users, all features | System administrators |
| `engineer` | Standard access: create/edit measurements, upload images | Regular users performing measurements |
| `operator` | Basic access: view and interact with existing data | Read-mostly users, observers |

New users who self-register receive the `operator` role by default.

## Managing Users (Admin UI)

The admin UI lists all users and their current roles.

- **Change role:** Select a new role from the dropdown next to any user.
- **Delete user:** Click the delete button next to any user.

**Note:** There is no "create user" form in the admin UI. Users must self-register via the application or REST API.

## Managing Users (REST API)

| Action | Method | Endpoint | Auth Required |
|--------|--------|----------|---------------|
| Create user | `POST` | `/api/v1/users/` | No |
| List users | `GET` | `/api/v1/users/` | Admin |
| Change role | `PUT` | `/api/v1/users/{id}/role` | Admin |
| Delete user | `DELETE` | `/api/v1/users/{id}` | Admin |

**Example: Promote a user to admin**

```bash
# Get admin token
TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/token \
  -d "username=admin&password=YOUR_ADMIN_PASSWORD" | jq -r .access_token)

# Promote user to admin
curl -X PUT http://localhost:8000/api/v1/users/{user_id}/role \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"role": "admin"}'
```

Replace `{user_id}` with the numeric ID from `GET /api/v1/users/`.

## Deleting Users

Deletion is permanent and cascades: deleting a user removes all their uploaded images and measurements.

**There is no undo.** Export any data you need before deleting a user.

Use the admin UI delete button or:

```bash
curl -X DELETE http://localhost:8000/api/v1/users/{user_id} \
  -H "Authorization: Bearer $TOKEN"
```

## Known Limitations

- **No password reset endpoint.** Users who forget their password need an admin to delete their account and re-register.
- **No account deactivation.** The only option is permanent deletion.
- **No registration control.** Open registration cannot be disabled without network-level controls (firewall or reverse proxy).
