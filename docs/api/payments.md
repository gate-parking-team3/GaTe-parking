# Payments (US 9)

Paying for a completed parking session. The provider is mocked (see `docs/SCOPE.md` — no real money moves), and the client tells the mock which outcome to produce (`success`, `failure` or `cancel`) so the demo and the tests can walk both paths. One charge per session, at most one payment record per session.

The charge is computed in `backend/src/payments/payment.ts`: full hours rounded up, 100 CZK per hour (`PAYMENT_RATE_PER_HOUR_CZK`). 3h30m → 4 full hours → 400 CZK.

```json
{
  "sessionId": "6911d00d0000000000000001",
  "reservationId": "6911c0ffee0000000000abcd",
  "lot": { "id": "6911bbbb0000000000000001", "name": "Main lot" },
  "spot": { "id": "6911aaaa0000000000000001", "spotNumber": "A1" },
  "entryTime": "2026-11-10T09:02:13.000Z",
  "exitTime": "2026-11-10T12:00:00.000Z",
  "amountDue": 300,
  "currency": "CZK",
  "status": "unpaid",
  "attempts": 1,
  "providerRef": null,
  "paidAt": null
}
```

`amountDue` is what the payment record holds, or — when no record exists yet — the computed charge for the session. `attempts` counts every payment attempt (success or not). A paid session can never be paid again.

## Rules

| Rule            | Detail                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| Owner only      | Only the owner of the session's reservation can see or pay it (admins included — same rule as US 3).  |
| Completed       | Only a session with `exitTime` set can be paid.                                                       |
| One per session | A charge exists at most once per session; a racing pay call reuses the record the other call created. |
| Retry           | A failed or cancelled charge stays `unpaid` and only raises `attempts`; the user can retry.           |

## Authentication

Every route needs `Authorization: Bearer <token>` (see `auth.md`), otherwise `401`. The caller is the signed-in user. Errors are always `{ "error": "..." }`. The routes share the `/api` rate limit.

## Endpoints

### `GET /api/payments/sessions/:sessionId`

The charge for one completed session (owner only), with `amountDue` computed if no payment record exists yet.

- `200` the payment record as the sample above.
- `400` malformed id.
- `401` not signed in.
- `403` someone else's session.
- `404` unknown session (or a session whose reservation record is missing).
- `409` the session is not completed (no `exitTime` yet).

### `POST /api/payments/sessions/:sessionId/pay`

Pay the charge. Only the owner can call it, only while the session is completed. No body fields other than `outcome` are accepted.

Body: `{ "outcome": "success" | "failure" | "cancel" }` — the mock provider's outcome.

- `200` the payment with `outcome` and `error` (on failure/cancel only). On success: `status: "paid"`, `providerRef` and `paidAt` set, `attempts` raised. On failure/cancel: `status: "unpaid"`, `attempts` raised, `error` is `"Payment failed"` or `"Payment cancelled"`.
- `400` malformed id or a body without a valid `outcome`.
- `401` not signed in.
- `403` someone else's session.
- `404` unknown session (or a session whose reservation record is missing).
- `409` the session is not completed, or it is already paid.
