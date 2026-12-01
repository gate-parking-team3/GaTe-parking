import { type FormEvent, useEffect, useState } from "react";
import { adminApi } from "../api/adminApi";
import { ApiError } from "../api/client";
import Icon from "../components/Icon";
import type {
  ParkingLot,
  ParkingSpot,
  ParkingSpotSize,
  ParkingSpotType,
} from "../types/spot";
import { TableSkeleton } from "../components/Skeleton";

const STATUS_PILL = {
  free: { label: "Free", tone: "green" },
  reserved: { label: "Booked", tone: "blue" },
  occupied: { label: "Vehicle parked", tone: "gray" },
} as const;

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

// US 10: the spots of one lot, and a form to add another (recorded in the audit log).
export default function AdminSpots() {
  const [lots, setLots] = useState<ParkingLot[] | null>(null);
  const [selectedLotId, setSelectedLotId] = useState("");
  const [spotNumber, setSpotNumber] = useState("");
  const [type, setType] = useState<ParkingSpotType>("standard");
  const [size, setSize] = useState<ParkingSpotSize>("standard");

  const [spots, setSpots] = useState<ParkingSpot[] | null>(null);
  const [isLoadingLots, setIsLoadingLots] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    adminApi.listLots().then(
      (data) => {
        if (!ignore) {
          setLots(data);
          if (data.length > 0) {
            setSelectedLotId((current) => current || data[0]?.id || "");
          }
          setIsLoadingLots(false);
        }
      },
      (err: unknown) => {
        if (!ignore) {
          setError(
            err instanceof Error ? err.message : "Failed to load parking lots.",
          );
          setIsLoadingLots(false);
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!selectedLotId) return;
    let ignore = false;
    adminApi.listSpots(selectedLotId).then(
      (data) => {
        if (!ignore) {
          setSpots(data.spots);
        }
      },
      () => {
        // Spots list failure shouldn't block spot creation
      },
    );
    return () => {
      ignore = true;
    };
  }, [selectedLotId, reloadKey]);

  const selectedLot = lots?.find((lot) => lot.id === selectedLotId);

  function selectLot(lotId: string) {
    setSelectedLotId(lotId);
    setSpots(null);
    setError(null);
    setSuccess(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedLotId) {
      setError("Please select a parking lot.");
      return;
    }
    if (!spotNumber.trim()) {
      setError("Spot number is required.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await adminApi.createSpot({
        spotNumber: spotNumber.trim(),
        lotId: selectedLotId,
        type,
        size,
        status: "free",
      });

      setSuccess(`Spot "${res.spot.spotNumber}" created successfully!`);
      setSpotNumber("");
      setReloadKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Failed to create parking spot. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoadingLots) {
    return <TableSkeleton label="Loading parking lots…" cols={4} />;
  }

  return (
    <>
      {lots && lots.length > 0 && (
        <div className="seg" role="group" aria-label="Parking lot">
          {lots.map((lot) => (
            <button
              key={lot.id}
              type="button"
              aria-pressed={lot.id === selectedLotId}
              onClick={() => selectLot(lot.id)}
            >
              {lot.name}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="err">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="ok-note">
          {success}
        </div>
      )}

      <section className="card" aria-label="Spots">
        {spots && spots.length > 0 && (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Spot</th>
                  <th>Type</th>
                  <th>Size</th>
                  <th>Right now</th>
                </tr>
              </thead>
              <tbody>
                {spots.map((spot) => (
                  <tr key={spot.id}>
                    <td>
                      <b>{spot.spotNumber}</b>
                    </td>
                    <td>
                      {spot.type === "ev" ? (
                        <span className="ev">
                          <Icon name="bolt" />
                          EV
                        </span>
                      ) : (
                        capitalize(spot.type)
                      )}
                    </td>
                    <td>{capitalize(spot.size)}</td>
                    <td>
                      <span className={`pill ${STATUS_PILL[spot.status].tone}`}>
                        {STATUS_PILL[spot.status].label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form className="form form-foot" onSubmit={handleSubmit} noValidate>
          <b>Add a spot{selectedLot ? ` to ${selectedLot.name}` : ""}</b>
          <div className="row">
            <div className="field">
              <label htmlFor="spot-number">Spot number</label>
              <input
                id="spot-number"
                className="input"
                type="text"
                autoComplete="off"
                value={spotNumber}
                onChange={(e) => setSpotNumber(e.target.value)}
                placeholder="A7"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="spot-type">Type</label>
              <select
                id="spot-type"
                className="select"
                value={type}
                onChange={(e) => setType(e.target.value as ParkingSpotType)}
              >
                <option value="standard">Standard</option>
                <option value="ev">EV charging</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="spot-size">Size</label>
              <select
                id="spot-size"
                className="select"
                value={size}
                onChange={(e) => setSize(e.target.value as ParkingSpotSize)}
              >
                <option value="small">Small</option>
                <option value="standard">Standard</option>
                <option value="large">Large</option>
              </select>
            </div>
          </div>
          <span className="hint">Letters, digits and hyphens only.</span>
          <div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting || !selectedLotId}
            >
              {isSubmitting ? "Adding…" : "Add spot"}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
