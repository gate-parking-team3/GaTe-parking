# Admin overview

`GET /api/admin/overview`: admin only (`401` without sign-in, `403` for a regular user).

```json
{
  "now": "2026-11-10T08:00:00.000Z",
  "totals": {
    "spots": 4,
    "free": 2,
    "reserved": 1,
    "occupied": 1,
    "evFree": 1
  },
  "perLot": [
    {
      "id": "...",
      "name": "Main lot",
      "total": 3,
      "free": 1,
      "reserved": 1,
      "occupied": 1,
      "evFree": 1
    }
  ],
  "todayBookings": 3,
  "parkedNow": 1,
  "attention": [
    {
      "type": "pending_account",
      "message": "Anna (anna@example.com) is waiting for approval",
      "refId": "<userId>"
    },
    {
      "type": "pending_permit",
      "message": "Anna submitted permit P-1 for review",
      "refId": "<userId>"
    },
    {
      "type": "overdue_parking",
      "message": "Spot A2 is still occupied after the reservation ended at 2026-11-10T07:00:00.000Z",
      "refId": "<reservationId>"
    }
  ]
}
```

- Spot counts describe the current moment, using the same rules as `GET /api/lots`. `evFree` is free EV spots.
- `todayBookings`: reservations (not cancelled) overlapping the current UTC day.
- `parkedNow`: reservations with status `active`.
- `attention`: users with status `pending` (`pending_account`, `refId` is the user id), permits waiting for review (`pending_permit`, `refId` is the user id), and active reservations past their end time (`overdue_parking`, `refId` is the reservation id).
