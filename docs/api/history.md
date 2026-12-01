# History (US 2)

Listing the caller's completed and cancelled parkings, newest first. The user id is taken from the token — only the caller's own rows are ever returned (administrators see other users' records through the audit log, US 10). Cancelled reservations never started, so they have no session, no charge, no payment record: their `date` is the planned start and their `spotNumber` shows the spot they were reserved on.

Each row joins the parking session, the spot, the lot and the payment:

```json
{
  "reservationId": "6911c0ffee0000000000abcd",
  "sessionId": "6911d00d0000000000000001",
  "status": "completed",
  "date": "2026-11-10T09:02:13.000Z",
  "entryTime": "2026-11-10T09:02:13.000Z",
  "exitTime": "2026-11-10T12:00:00.000Z",
  "spotId": "6911aaaa0000000000000001",
  "spotNumber": "A1",
  "lotId": "6911bbbb0000000000000001",
  "lotName": "Main lot",
  "amountDue": 300,
  "pricePaid": 300,
  "paymentStatus": "paid"
}
```

- `date` = the session `entryTime` for a completed parking (the day it happened), or the reservation `startTime` for a cancelled one.
- `amountDue` = the payment record's `amountDue`, or — when no payment record exists yet — the computed charge for the session (see `payments.md`). `null` for a cancelled parking or a completed parking whose session is missing.
- `pricePaid` = `amountDue` when the payment is `paid`, otherwise `0`.
- `paymentStatus` = `"paid"` when the payment exists and is paid, `"unpaid"` when it exists and is not, `null` when there is no payment record.

A missing session, spot or lot never fails the list: the missing fields render as `null` and the rest of the row is still returned.

## Rules

| Rule        | Detail                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| Owner only  | Only the caller's own completed and cancelled reservations, newest `date` first.                                            |
| Scope       | Only `completed` and `cancelled` reservations. Upcoming and in-progress `reserved`/`active` reservations never appear here. |
| Broken link | A missing session, spot or lot renders `null` fields, never an error.                                                       |

## Authentication

`Authorization: Bearer <token>` (see `auth.md`), otherwise `401`. Errors are always `{ "error": "..." }`. The route shares the `/api` rate limit.

## Endpoints

### `GET /api/history`

The caller's completed and cancelled parkings, newest `date` first: `200` and an array of the records above.

- `200` the records (empty array when there is nothing to show).
- `401` not signed in.
