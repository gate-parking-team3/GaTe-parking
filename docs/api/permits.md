# Disabled-parking permit API

A user can submit a disabled-parking permit. Once an admin approves it and while it has not expired, the user can see and book `disabled` spots (see [reservations.md](reservations.md)). All endpoints need `Authorization: Bearer <token>`; the admin ones need the `admin` role (401 not signed in, 403 otherwise). Errors have the shape `{ "error": "<message>" }`.

A user is **entitled** when `status` is `approved` and `validUntil` is today or later (UTC date).

## Permit

```json
{
  "number": "ZTP-123",
  "validUntil": "2027-01-31",
  "fileName": "ztp.png",
  "hasFile": true,
  "status": "pending",
  "submittedAt": "2026-12-06T10:00:00.000Z",
  "reviewedAt": null
}
```

`status` is `pending`, `approved` or `rejected`. The uploaded file is never part of any JSON response; `hasFile` says whether one exists.

## Endpoints

### `GET /api/me/permit`

`200 { "permit": Permit | null }`.

### `PUT /api/me/permit`

Submits (or replaces) the caller's permit. The status is always set to `pending`, also when an approved permit is replaced, so it has to be approved again.

Body, no other fields allowed:

| Field        | Rules                                                                                                                                                |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `number`     | required, 1-50 characters                                                                                                                            |
| `validUntil` | required, `YYYY-MM-DD`, a real date after today                                                                                                      |
| `fileName`   | optional, at most 120 characters, no control characters                                                                                              |
| `fileData`   | optional base64 data URL: `data:image/jpeg;base64,...`, `image/png` or `application/pdf`, max 1.5 MB decoded; the file signature must match the type |

Responses: `200 { "permit": Permit }`, `400` for invalid input. This route accepts bodies up to 2.5 MB; every other route keeps the 100 kB limit.

### `GET /api/admin/permits`

Pending and approved permits, newest first: `200 { "permits": [ { "userId", "name", "email", ...Permit } ] }`. No file data.

### `PATCH /api/admin/permits/:userId`

Body `{ "status": "approved" | "rejected" }` (nothing else). `200 { "permit": { "userId", "name", "email", ...Permit } }`; `400` invalid body; `404` unknown user or no permit; `409` approving an already expired permit. Written to the audit log as `permit.reviewed`.

### `GET /api/admin/permits/:userId/file`

Admins only. Returns the uploaded file with its own content type, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`. `404` when there is no file.
