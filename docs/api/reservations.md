# Parking lots and reservations (US 4, US 3, US 7, US 11)

Booking a parking spot for a vehicle and a time window (US 4), editing an upcoming booking (US 11), listing the caller's current reservations (US 7), then starting and ending the parking (US 3). MongoDB stores `_id`; the API returns `id`.

```json
{
  "id": "6911c0ffee0000000000abcd",
  "userId": "6908abc12345678901234568",
  "vehicleId": "6908abc12345678901234567",
  "spotId": "6911aaaa0000000000000001",
  "lotId": "6911bbbb0000000000000001",
  "status": "reserved",
  "startTime": "2026-11-10T09:00:00.000Z",
  "endTime": "2026-11-10T11:00:00.000Z"
}
```

## Rules

| Rule            | Detail                                                                                                                                                                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Time window     | ISO date-times. `endTime` must be after `startTime`. `startTime` may be at most 5 minutes in the past.                                                                                                                                                           |
| Overlap         | Windows overlap when each starts before the other ends. Back-to-back bookings (one ends at 10:00, the next starts at 10:00) are allowed.                                                                                                                         |
| Blocking        | Reservations with status `reserved` or `active` hold their spot and their vehicle. `completed` and `cancelled` free them. A parking session also holds its spot: from entry to exit, and while the car is still parked, for windows starting by now (see below). |
| One per vehicle | A vehicle cannot hold two overlapping reservations, even on different spots.                                                                                                                                                                                     |
| Suitability     | A vehicle fits a spot of its own size or larger. EV spots are for electric cars only. Combustion cars get standard spots. Electric cars get EV and standard spots.                                                                                               |
| Disabled spots  | Offered and bookable (create and edit) only to users with an approved, unexpired permit, see [permits.md](permits.md). For everyone else they are left out of `available-spots` and booking them gives `422`.                                                    |
| Spot status     | Availability for a window is computed from reservations and sessions. Booking does not change the spot's `status` field.                                                                                                                                         |

The rules live in `backend/src/reservations/reservation.rules.ts` (`spotSuitsVehicle`, `windowsOverlap`, `parseTimeWindow`, `BLOCKING_STATUSES`) so other stories reuse them instead of rewriting them.

## Automatic start and end (US 3)

Parking starts and ends with the booking, so nobody has to press a button:

- At `startTime` a `reserved` booking becomes `active` and a parking session opens with `entryTime` = `startTime`.
- At `endTime` an `active` booking becomes `completed` and its session closes with `exitTime` = `endTime`. The amount is then due (see [payments.md](payments.md)) and the parking shows in History.
- A user who leaves early still calls `POST /api/reservations/:id/end` and pays only for the time used.
- Cancel before the start: a booking that is in progress cannot be deleted, so a no-show owes the booked time.

There is no background worker, so the server catches up whenever someone reads parking data: every request under `/api/lots`, `/api/reservations`, `/api/payments`, `/api/history`, `/api/admin/reservations` and `/api/admin/overview` first moves the bookings that are due (`settleDueParkings` in `backend/src/reservations/settle.ts`). It is safe to run twice, and a booking that cannot move yet (its spot is still held) is retried on the next read. A booking nobody reads stays as it is until the next read.

## Authentication

Every route needs `Authorization: Bearer <token>` (see `auth.md`), otherwise `401`. The caller is the signed-in user. Errors are always `{ "error": "..." }`. The routes share the `/api` rate limit.

## Endpoints

### `GET /api/lots`

All parking lots: `200` and an array of `{ id, name, address, totalCapacity, evCapacity, disabledCapacity }`.

### `GET /api/lots/:lotId/available-spots?vehicleId=&start=&end=&evOnly=true`

Spots in the lot that suit the vehicle and are free for the whole window. `evOnly=true` keeps EV spots only.

- `200` `{ lotId, start, end, spots: [{ id, spotNumber, lotId, type, size, status }] }`
- `400` invalid id or time window, `404` unknown lot or a vehicle that is not the caller's.

### `POST /api/reservations`

Body: `{ vehicleId, spotId, startTime, endTime }`. The lot is taken from the spot and the owner from the token.

- `201` the new reservation with status `reserved`.
- `400` invalid id or time window.
- `404` unknown spot, or a vehicle that is not the caller's.
- `422` the spot does not suit the vehicle.
- `409` the spot or the vehicle is already booked for an overlapping window (also when two people book the same spot at the same moment).
  The `error` text says which one: the vehicle already has a booking then ("… already has a booking at this time. Pick another time or vehicle."), or the spot is taken ("Spot A4 is already taken at this time. Pick another spot."). `PATCH` uses the same two texts.

### `GET /api/reservations/mine`

The caller's reservations in every status, latest `startTime` first: `200` and an array.

### `GET /api/reservations/active` (US 7)

The caller's upcoming and in-progress reservations, soonest `startTime` first. The user id is taken from the token. The server's current time decides which `reserved` rows are still upcoming. Parking starts and ends with the booking, see [Automatic start and end](#automatic-start-and-end-us-3): a booking whose `startTime` has passed is already `active` when it is read.

| Status      | Included                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------ |
| `reserved`  | Only while `endTime` is after now. A row whose end has passed, or whose end is now, is left out. |
| `active`    | Always, including when `endTime` has already passed.                                             |
| `completed` | Never. History is US 2.                                                                          |
| `cancelled` | Never. History is US 2.                                                                          |

`startTime` and `endTime` stay the planned window. The real arrival is `ParkingSession.entryTime` and is not part of this response.

`200` and an array. Each item:

```json
{
  "id": "6911c0ffee0000000000abcd",
  "status": "reserved",
  "startTime": "2026-11-10T09:00:00.000Z",
  "endTime": "2026-11-10T11:00:00.000Z",
  "vehicle": {
    "id": "6908abc12345678901234567",
    "licensePlate": "1AB2345",
    "brand": "Skoda",
    "model": "Octavia",
    "engineType": "combustion",
    "size": "standard"
  },
  "parkingSpot": {
    "id": "6911aaaa0000000000000001",
    "spotNumber": "A1",
    "type": "standard",
    "size": "standard",
    "lotId": "6911bbbb0000000000000001"
  }
}
```

A vehicle that is missing, or that belongs to someone else, is `null`. A spot that can no longer be loaded is `null` too. The reservation itself is still returned, without the other person's vehicle details. No matching reservations: `200` and `[]`.

`401` `{ "error": "Not signed in" }` when the caller is not signed in.

### `GET /api/reservations/:id`

One reservation, for its owner or an admin: `200`. `400` malformed id, `403` someone else's, `404` not found.

### `PATCH /api/reservations/:id` (US 11)

Edit an upcoming reservation. Its owner or an admin can call it, only while the reservation is `reserved` and its `startTime` is still in the future.

Body: any of `{ startTime, endTime, vehicleId, spotId }`. Missing fields keep their current value. The merged result is checked like a new booking: valid time window, a vehicle of the reservation's owner (also when an admin edits it), a spot that suits the vehicle. The lot is taken from the spot. The reservation's own current window never conflicts with the edit.

- `200` the updated reservation.
- `400` empty body (none of the four fields), invalid id or time window.
- `403` someone else's reservation.
- `404` reservation or spot not found, or a vehicle that is not the owner's.
- `422` the spot does not suit the vehicle.
- `409` the reservation is not upcoming and `reserved` (started, completed, cancelled or its start has passed), the spot or the vehicle is already booked by another reservation for an overlapping window, the spot still has a parked car (for a window starting by now), or the reservation changed while it was being saved, e.g. by a check-in or another edit (reload and retry).

The reservation keeps its old slot until the new one is secured: the backend first holds the new slot with a temporary reservation, checks for a rival booking, then moves the reservation and removes the hold. If two requests race for the same slot, at least one gets `409`, as for `POST`. The edit is checked against the reservation as the request read it, so an edit never silently overwrites another one saved meanwhile. Holds have a `holdExpiresAt` field, are never returned by the API and cannot be started or edited; a hold left behind by a crash is deleted by a TTL index about a minute later.

### `POST /api/reservations/:id/start` (US 3)

Check-in ("Start Parking"). No body. Only the reservation's owner can call it (admins too get `403`), only while the reservation is `reserved` and only inside its window (`startTime <= now < endTime`). Sets the reservation to `active` and opens a parking session with `entryTime` = now.

- `200` `{ reservation, session }`:

```json
{
  "reservation": {
    "id": "6911c0ffee0000000000abcd",
    "userId": "6908abc12345678901234568",
    "vehicleId": "6908abc12345678901234567",
    "spotId": "6911aaaa0000000000000001",
    "lotId": "6911bbbb0000000000000001",
    "status": "active",
    "startTime": "2026-11-10T09:00:00.000Z",
    "endTime": "2026-11-10T11:00:00.000Z"
  },
  "session": {
    "id": "6911d00d0000000000000001",
    "spotId": "6911aaaa0000000000000001",
    "vehicleId": "6908abc12345678901234567",
    "reservationId": "6911c0ffee0000000000abcd",
    "entryTime": "2026-11-10T09:02:13.000Z",
    "exitTime": null
  }
}
```

- `400` malformed id, `403` someone else's reservation, `404` not found.
- `409` the reservation is not `reserved` (already started, completed or cancelled, also when two starts race), or the spot or the vehicle still has an open parking session (for example the previous driver has not left yet).
- `422` outside the reservation window.

### `POST /api/reservations/:id/end` (US 3)

Check-out ("End Parking"). No body. Owner only, and only while the reservation is `active`; ending after `endTime` is allowed. Sets the reservation to `completed` and the session's `exitTime` to now.

- `200` `{ reservation, session }` with `status: "completed"` and `exitTime` set.
- `400`, `403`, `404` as for start. `409` the reservation is not `active`.

### `DELETE /api/reservations/:id` (US 6)

Delete a reservation permanently. Its owner or an admin can call it, for any reservation that is not in progress (`reserved`, `completed` or `cancelled`). The spot and the vehicle are free for that window right away. Closed parking sessions of a completed reservation are kept. The owner gets a `deleted` in-app notification (US 8, see [notifications.md](notifications.md)).

- `204` deleted, no body.
- `400` malformed id. `403` someone else's reservation. `404` not found.
- `409` parking is in progress (the reservation is `active` or has an open session), or the reservation changed while it was being deleted, e.g. by a check-in or an edit (reload and retry).

### Parking and spot status

The reservation keeps its booked `startTime`/`endTime`; the real arrival and departure are the session's `entryTime`/`exitTime`. The spot's `status` field is not written. A spot is occupied while it has an open session (`exitTime` null). An open session blocks windows that start by now, also when the driver stays past `endTime`, but not later windows: nobody knows when the car leaves, and its active reservation already holds the booked window. If the car is still there when the next booking starts, that check-in gets `409`. After the end, the completed reservation no longer blocks the spot, so the rest of the window is free again. The database allows one open session per spot and per vehicle.

Start opens the session before switching the status, and end closes the session before switching it. A start or end that stopped halfway (e.g. a database error) can simply be retried.

## Sample data

`npm run seed -w backend` adds two lots ("Main lot" with 12 spots, "North lot" with 4) covering every spot type and size.

## Admin: all bookings

`GET /api/admin/reservations` (admin only; `401` without sign-in, `403` for a
regular user) lists bookings of all users, newest start first.

Query: `status` (`reserved|active|completed|cancelled`), `lotId`, `limit`
(1-100, default 50), `skip` (default 0). Invalid values give `400`.

```json
[
  {
    "id": "6911cccc0000000000000001",
    "status": "reserved",
    "startTime": "2026-11-10T07:00:00.000Z",
    "endTime": "2026-11-10T09:00:00.000Z",
    "userId": "...",
    "vehicleId": "...",
    "spotId": "...",
    "lotId": "...",
    "user": { "id": "...", "name": "Anna", "email": "anna@example.com" },
    "vehicle": {
      "licensePlate": "1AB 2345",
      "brand": "Skoda",
      "model": "Octavia"
    },
    "spot": { "spotNumber": "A1" },
    "lot": { "id": "...", "name": "Main lot" }
  }
]
```

`userId` (the owner), `vehicleId`, `spotId` and `lotId` are always set; the
change form of an admin uses them, together with
`GET /api/admin/employees/:id/vehicles` for the owner's vehicles.
`user`, `vehicle`, `spot` and `lot` are `null` if the linked record no longer
exists. Admins edit and delete any booking with the existing
`PATCH /api/reservations/:id` and `DELETE /api/reservations/:id`.
