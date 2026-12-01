import { useState, type FormEvent } from "react";
import { vehicleApi } from "../api/vehicleApi";
import {
  isValidLicensePlate,
  LICENSE_PLATE_MAX_LENGTH,
  LICENSE_PLATE_MIN_LENGTH,
  type Vehicle,
  type VehicleInput,
} from "../types/vehicle";
import Modal from "./Modal";
import VehicleFields from "./VehicleFields";

type VehicleEditFormProps = {
  vehicle: Vehicle;
  onSaved: (vehicle: Vehicle) => void;
  onCancel: () => void;
  /** Called after the vehicle was removed. Without it there is no Remove button. */
  onRemoved?: (vehicle: Vehicle) => void;
};

export default function VehicleEditForm({
  vehicle,
  onSaved,
  onCancel,
  onRemoved,
}: VehicleEditFormProps) {
  const [values, setValues] = useState<VehicleInput>({
    licensePlate: vehicle.licensePlate,
    brand: vehicle.brand,
    model: vehicle.model,
    engineType: vehicle.engineType,
    size: vehicle.size,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setField<K extends keyof VehicleInput>(
    field: K,
    value: VehicleInput[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidLicensePlate(values.licensePlate)) {
      setError(
        `License plate must be ${LICENSE_PLATE_MIN_LENGTH}–${LICENSE_PLATE_MAX_LENGTH} letters or digits (spaces and hyphens are ignored).`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await vehicleApi.update(vehicle.id, values));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Saving failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    setError(null);
    try {
      await vehicleApi.remove(vehicle.id);
      onRemoved?.(vehicle);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Removing failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Edit vehicle" onClose={onCancel} busy={busy}>
      <form className="form" onSubmit={handleSubmit} noValidate>
        <div className="modal-b">
          {error && (
            <div role="alert" className="err">
              {error}
            </div>
          )}
          <VehicleFields values={values} onChange={setField} />
        </div>
        <div className="modal-f">
          {onRemoved && (
            <button
              type="button"
              className="btn btn-ghost is-danger start"
              onClick={() => void handleRemove()}
              disabled={busy}
            >
              Remove
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
