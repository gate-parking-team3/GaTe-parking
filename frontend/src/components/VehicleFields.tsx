import { useId } from "react";
import type { EngineType, VehicleInput, VehicleSize } from "../types/vehicle";

type VehicleFieldsProps = {
  values: VehicleInput;
  onChange: <K extends keyof VehicleInput>(
    field: K,
    value: VehicleInput[K],
  ) => void;
  plateError?: string | null;
  autoFocusPlate?: boolean;
};

const ENGINES: { value: EngineType; label: string }[] = [
  { value: "combustion", label: "Petrol / diesel" },
  { value: "electric", label: "Electric" },
];

const SIZES: { value: VehicleSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "standard", label: "Standard" },
  { value: "large", label: "Large" },
];

/** The five vehicle inputs, shared by "Add a vehicle" and "Edit vehicle". */
export default function VehicleFields({
  values,
  onChange,
  plateError = null,
  autoFocusPlate = false,
}: VehicleFieldsProps) {
  const id = useId();
  const noteId = `${id}-plate-note`;

  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-plate`}>License plate</label>
        <input
          id={`${id}-plate`}
          className="input plate-input"
          type="text"
          autoFocus={autoFocusPlate}
          autoComplete="off"
          placeholder="1AB 2345"
          value={values.licensePlate}
          onChange={(e) => onChange("licensePlate", e.target.value)}
          maxLength={24}
          aria-invalid={plateError ? true : undefined}
          aria-describedby={noteId}
          required
        />
        {plateError ? (
          <span id={noteId} className="field-err">
            {plateError}
          </span>
        ) : (
          <span id={noteId} className="hint">
            The gate opens for this plate. For example 1AB 2345.
          </span>
        )}
      </div>

      <div className="row">
        <div className="field">
          <label htmlFor={`${id}-brand`}>Brand</label>
          <input
            id={`${id}-brand`}
            className="input"
            type="text"
            placeholder="Skoda"
            value={values.brand}
            onChange={(e) => onChange("brand", e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-model`}>Model</label>
          <input
            id={`${id}-model`}
            className="input"
            type="text"
            placeholder="Octavia"
            value={values.model}
            onChange={(e) => onChange("model", e.target.value)}
            required
          />
        </div>
      </div>

      <div className="field">
        <span className="label" id={`${id}-engine`}>
          Engine
        </span>
        <div
          className="choice"
          role="radiogroup"
          aria-labelledby={`${id}-engine`}
        >
          {ENGINES.map(({ value, label }) => (
            <label key={value}>
              <input
                type="radio"
                name={`${id}-engine`}
                value={value}
                checked={values.engineType === value}
                onChange={() => onChange("engineType", value)}
              />
              {label}
            </label>
          ))}
        </div>
        {values.engineType === "electric" && (
          <span className="hint">Electric vehicles can use EV spots.</span>
        )}
      </div>

      <div className="field">
        <span className="label" id={`${id}-size`}>
          Size
        </span>
        <div
          className="choice three"
          role="radiogroup"
          aria-labelledby={`${id}-size`}
        >
          {SIZES.map(({ value, label }) => (
            <label key={value}>
              <input
                type="radio"
                name={`${id}-size`}
                value={value}
                checked={values.size === value}
                onChange={() => onChange("size", value)}
              />
              {label}
            </label>
          ))}
        </div>
      </div>
    </>
  );
}
