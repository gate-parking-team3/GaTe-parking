import { useState, type FormEvent, type KeyboardEvent } from "react";
import { vehicleApi } from "../api/vehicleApi";
import {
  isValidLicensePlate,
  LICENSE_PLATE_MAX_LENGTH,
  LICENSE_PLATE_MIN_LENGTH,
  type Vehicle,
  type VehicleInput,
} from "../types/vehicle";
import Icon from "./Icon";
import VehicleFields from "./VehicleFields";

type AddVehicleModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onAdded: (vehicle: Vehicle) => void;
};

const emptyVehicle: VehicleInput = {
  licensePlate: "",
  brand: "",
  model: "",
  engineType: "combustion",
  size: "standard",
};

export default function AddVehicleModal({
  isOpen,
  onClose,
  onAdded,
}: AddVehicleModalProps) {
  const [values, setValues] = useState<VehicleInput>(emptyVehicle);
  const [saving, setSaving] = useState(false);
  const [plateError, setPlateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  function setField<K extends keyof VehicleInput>(
    field: K,
    value: VehicleInput[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function close() {
    setValues(emptyVehicle);
    setPlateError(null);
    setError(null);
    onClose();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !saving) close();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!isValidLicensePlate(values.licensePlate)) {
      setPlateError(
        `Use ${LICENSE_PLATE_MIN_LENGTH}–${LICENSE_PLATE_MAX_LENGTH} letters or digits. Spaces and hyphens are ignored.`,
      );
      return;
    }
    setPlateError(null);
    setSaving(true);
    try {
      const created = await vehicleApi.create(values);
      onAdded(created);
      close();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Adding the vehicle failed. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    // The backdrop only forwards Escape and outside clicks; the dialog itself is focusable content.
    <div
      className="backdrop"
      onClick={() => !saving && close()}
      onKeyDown={handleKeyDown}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-vehicle-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-h">
          <h2 id="add-vehicle-title">Add a vehicle</h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={close}
            disabled={saving}
            aria-label="Close"
          >
            <Icon name="x" small />
          </button>
        </div>

        <form className="form" onSubmit={handleSubmit} noValidate>
          <div className="modal-b">
            {error && (
              <div role="alert" className="err">
                {error}
              </div>
            )}

            <VehicleFields
              values={values}
              onChange={setField}
              plateError={plateError}
              autoFocusPlate
            />
          </div>

          <div className="modal-f">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={close}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving…" : "Add vehicle"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
