# Authentication and employee access API

Sign-in uses a JSON Web Token (JWT). After login, send it on every protected request:

```
Authorization: Bearer <token>
```

Tokens expire after 8 hours. Logout is done on the frontend by forgetting the token. The account is checked on every request, so disabling an employee or changing their role takes effect immediately, even for tokens already issued.

Requests are rate limited per IP address over 15 minutes: 10 failed logins (successful logins do not count) and 300 requests to the signed-in endpoints. Over the limit the API answers `429` with `{ "error": "..." }` and a `RateLimit` header saying when to retry.

Errors have the shape `{ "error": "<message>" }`. A malformed JSON body gets 400 `Invalid request`; an unexpected server failure gets 500 `Something went wrong`.

## User

```json
{
  "id": "6720f1...",
  "email": "petr@gate.cz",
  "name": "Petr",
  "role": "user",
  "status": "active"
}
```

| Field    | Values                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| `role`   | `user`, `admin`                                                                                                  |
| `status` | `pending` (invited and not yet activated, or waiting for approval), `active` (may sign in), `disabled` (blocked) |

The password hash is never returned.

## Endpoints

### `POST /api/auth/login`

Body: `{ "email": "petr@gate.cz", "password": "..." }`. The email is case-insensitive.

| Status | Body                                                          |
| ------ | ------------------------------------------------------------- |
| 200    | `{ "token": "...", "user": User }`                            |
| 400    | Email or password missing                                     |
| 401    | `Wrong email or password` (same message for an unknown email) |
| 403    | `Account is waiting for approval` or `Account is disabled`    |

### `POST /api/auth/register`

Public self-registration. Body: `{ "name": "Eva Nova", "email": "eva@gate.cz", "password": "..." }` and nothing else (any other field, such as `role` or `status`, is refused with 400). Name 2-150 characters, email valid and at most 254 characters (trimmed, lower-cased), password at least 8 characters and at most 72 bytes. The account is always created with role `user` and status `pending`, so it cannot sign in (login answers 403 `Account is waiting for approval`) until an admin approves it with `PATCH /api/admin/employees/:id` and `{ "status": "active" }` (written to the audit log as `user.approved`). Rate limited to 10 registrations per IP per 15 minutes.

| Status | Body                                                         |
| ------ | ------------------------------------------------------------ |
| 201    | `{ "user": { "id", "name", "email", "status": "pending" } }` |
| 400    | Invalid or unknown fields                                    |
| 409    | `Email already registered`                                   |
| 429    | Too many registrations                                       |

### `GET /api/auth/me`

Signed-in users. Returns `{ "user": User }`, or 401 when the token is missing, invalid or expired, or the account is no longer active.

### `GET /api/admin/employees`

Admins only (401 when not signed in, 403 for non-admins). Returns `{ "employees": User[] }` sorted by name.

### `GET /api/admin/employees/:id`

Admins only. Returns `{ "employee": User }`, or 404.

### `GET /api/admin/employees/:id/vehicles`

Admins only. Returns the employee's vehicles in the same shape as `GET /api/vehicles` (including `evCharging`), or 404 when the employee does not exist.

### `PATCH /api/admin/employees/:id`

Admins only. Changes an employee's role and/or access status. Send one or both:

```json
{ "role": "admin", "status": "active" }
```

Use it to approve a pending employee (`status: active`), block one (`status: disabled`) or make someone an admin. Returns `{ "employee": User }`, 400 for invalid values or when admins try to remove their own admin access, or 404.

## Protecting your own endpoints

```ts
import { requireAuth, requireRole } from "./auth/middleware.js";

router.get("/mine", requireAuth(users, jwtSecret), (req, res) => {
  // req.user is the signed-in, active user
});
router.delete(
  "/:id",
  requireAuth(users, jwtSecret),
  requireRole("admin"),
  handler,
);
```

## First admin

Nobody can approve accounts until an admin exists. Create one locally (MongoDB must be running):

```
npm run create-admin -w backend -- hynek@gate.cz "Hynek" "a-strong-password"
```

The password needs at least 8 characters and at most 72 bytes (bcrypt ignores anything longer). Running it again for an existing email makes that account an active admin; its name and password stay unchanged.

## Employee invitations and activation

Invitation links expire after 24 hours and can be used once.

### `POST /api/admin/employees`

Admins only (401 when not signed in, 403 for non-admins). Send either a `name` or both `firstName` and `lastName`, plus an email:

```json
{ "firstName": "Jana", "lastName": "Nova", "email": "jana@gate.cz" }
```

The full name (`name`, or `firstName` and `lastName` joined with a space) must be 2–150 characters after trimming; when `name` is sent, `firstName` and `lastName` are ignored. The email must be valid and at most 254 characters; it is trimmed and lower-cased. The new employee gets role `user` and status `pending` until they activate the account.

| Status | Body                                                                           |
| ------ | ------------------------------------------------------------------------------ |
| 201    | `{ "employee": User, "invitation": { "token": string, "expiresAt": string } }` |
| 400    | `{ "error": "Valid name and email are required" }`                             |
| 409    | `{ "error": "Email already registered" }`                                      |

The API does not send invitation emails yet. The `invitation.token` in the 201 response is the only time the server reveals the token (the database keeps just a hash), in every environment including production. The admin app builds the activation link `<site>/activate?token=<token>` from it and the admin copies it to the employee. If the link is lost or expires, the employee has to be invited again.

### `POST /api/admin/employees/:id/invitation`

Admins only. Creates a new activation link for an employee who is still `pending` (for example when the first link was lost or expired). The previous link stops working at once. The response is the same `invitation` object as when registering; the raw token is shown only in this response.

| Status | Body                                                                                     |
| ------ | ---------------------------------------------------------------------------------------- |
| 200    | `{ "invitation": { "token": string, "expiresAt": string } }`                             |
| 404    | `{ "error": "Employee not found" }`                                                      |
| 409    | `{ "error": "Only people who have not activated yet can get a new link" }` (not pending) |

### `DELETE /api/admin/employees/:id`

Admins only. Permanently removes an account. Refused for your own account and for anyone who has vehicles or reservations; disable those accounts with `PATCH` instead, so bookings and history keep pointing at a real person.

| Status | Body                                                                                |
| ------ | ----------------------------------------------------------------------------------- |
| 204    | (empty)                                                                             |
| 400    | `{ "error": "You cannot delete your own account" }`                                 |
| 404    | `{ "error": "Employee not found" }`                                                 |
| 409    | `{ "error": "This person has vehicles or bookings. Disable the account instead." }` |

### `POST /api/auth/activate`

Public endpoint. Activate an account with the 64-character hexadecimal invitation token and choose a password:

```json
{ "token": "<invitation-token>", "password": "a-strong-password" }
```

The password must meet the length limits described under [First admin](#first-admin). Activation does not sign the user in; call `POST /api/auth/login` afterwards.

| Status | Body                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------- |
| 200    | `{ "user": User }`                                                                                            |
| 400    | `{ "error": "Invalid token or password (8+ characters, max 72 bytes)" }`                                      |
| 400    | `{ "error": "Activation link is invalid, expired or already used" }` (also when the account is not `pending`) |

### `GET /api/dev/invitations/:email`

Development only; this endpoint is not mounted in production. Requires an admin bearer token. Returns `{ "activationUrl": "...", "expiresAt": "..." }`, or 404 with `{ "error": "Invitation not found" }` if there is no invitation in the in-memory development inbox. The inbox lives in server memory: it is empty after a restart, and an entry stays after the invitation is used. Use the token from the activation URL in the `POST /api/auth/activate` request.
