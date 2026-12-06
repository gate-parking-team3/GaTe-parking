# Parking lots and availability (US 1)

Every endpoint requires authentication. Errors use `{ "error": "..." }`.

## `GET /api/lots`

Lists parking lots with their current availability. Each item includes:

```json
{
  "id": "6911bbbb0000000000000001",
  "name": "Main lot",
  "address": "Main Street 1",
  "totalCapacity": 12,
  "evCapacity": 3,
  "disabledCapacity": 1,
  "availability": {
    "total": 12,
    "available": 9,
    "occupied": 2,
    "reserved": 1
  }
}
```

Availability totals are based on the parking spots assigned to each lot. A spot
with an open parking session, an overlapping reservation at the current time,
or an explicit `reserved` / `occupied` spot status is not available.

## `GET /api/lots/:lotId`

Returns the lot, its current availability, and its individual spots:

```json
{
  "id": "6911bbbb0000000000000001",
  "name": "Main lot",
  "address": "Main Street 1",
  "totalCapacity": 12,
  "evCapacity": 3,
  "disabledCapacity": 1,
  "availability": {
    "total": 12,
    "available": 9,
    "occupied": 2,
    "reserved": 1
  },
  "spots": [
    {
      "id": "6911aaaa0000000000000001",
      "spotNumber": "A1",
      "lotId": "6911bbbb0000000000000001",
      "type": "standard",
      "size": "standard",
      "status": "free"
    }
  ]
}
```

For spots currently held by a reservation or an open parking session, the
returned status reflects the current state (`reserved` or `occupied`), even if
the persisted spot status has not yet changed.

- `200`: the lot was found.
- `400`: malformed lot id.
- `404`: no lot has that id.

## `GET /api/lots/:lotId/available-spots` (US 4)

Returns spots that suit the caller's vehicle and are free for the whole
requested time window. See [reservations.md](reservations.md) for query
parameters and response details.

## EV chargers: `evAvailable`

`GET /api/lots` and `GET /api/lots/:lotId` also return `evAvailable`: the number
of EV spots in the lot that are free right now (not occupied and not under a
reservation covering the current time). `evCapacity` stays the total number of
EV spots. The field is additive; nothing else changed.

```json
{ "id": "6911bbbb0000000000000001", "evCapacity": 3, "evAvailable": 2 }
```

## `GET /api/lots/:lotId/spots` (spot map)

Returns every spot of the lot with its state for a time window and, optionally,
for a vehicle. Requires sign-in.

Query parameters (all optional):

- `start`, `end`: ISO date-times. Send both or neither. Same rules as
  `available-spots` (end after start, start not in the past). Without them the
  window is now to now + 1 minute, so `state` shows the current situation.
- `vehicleId`: one of the caller's vehicles. Without it only `taken` and
  `permit_needed` can be reported.

```json
[
  {
    "id": "6911aaaa0000000000000001",
    "spotNumber": "A1",
    "lotId": "6911bbbb0000000000000001",
    "type": "standard",
    "size": "standard",
    "state": "free",
    "available": true,
    "reason": null
  }
]
```

- `state`: `free`, `reserved` (held by a reservation in the window) or
  `occupied` (a car is parked there now).
- `available`: true when the spot is free in the window and suits the vehicle.
- `reason` when not available: `taken` (state is not free), `permit_needed`
  (disabled spot and the caller has no approved, unexpired permit), `ev_only`
  (EV spot, vehicle is not electric), `too_small` (spot smaller than the vehicle).
- `400`: malformed lot or vehicle id, only one of `start`/`end`, bad window.
  `401`: not signed in. `404`: lot not found, or the vehicle is not the caller's.

`GET /api/lots/:lotId/available-spots` is unchanged.
