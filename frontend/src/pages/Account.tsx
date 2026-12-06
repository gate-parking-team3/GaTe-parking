import { type FormEvent, useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { type Permit, permitApi } from "../api/permitApi";
import PermitStatusPill from "../components/PermitStatusPill";
import { ListSkeleton } from "../components/Skeleton";
import { useAuth } from "../context/AuthContext";

const MAX_FILE_BYTES = 1.5 * 1024 * 1024;
const FILE_TYPES = ["image/jpeg", "image/png", "application/pdf"];

type FieldErrors = { number?: string; validUntil?: string; file?: string };

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function Account() {
  const { user } = useAuth();
  const [permit, setPermit] = useState<Permit | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [number, setNumber] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let ignore = false;
    permitApi.mine().then(
      (data) => {
        if (ignore) return;
        setPermit(data.permit);
        if (data.permit) {
          setNumber(data.permit.number);
          setValidUntil(data.permit.validUntil);
        }
        setIsLoading(false);
      },
      (err: unknown) => {
        if (ignore) return;
        setLoadError(
          err instanceof ApiError
            ? err.message
            : "Could not load your permit. Please try again.",
        );
        setIsLoading(false);
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadKey]);

  function retry() {
    setLoadError(null);
    setIsLoading(true);
    setReloadKey((k) => k + 1);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;

    const trimmed = number.trim();
    const errors: FieldErrors = {};
    if (trimmed.length < 1 || trimmed.length > 50) {
      errors.number = "Permit number must be 1 to 50 characters.";
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil) || validUntil <= todayIso()) {
      errors.validUntil = "Choose a date in the future.";
    }
    if (file) {
      if (!FILE_TYPES.includes(file.type)) {
        errors.file = "The file must be a JPEG, PNG or PDF.";
      } else if (file.size > MAX_FILE_BYTES) {
        errors.file = "The file must be 1.5 MB or smaller.";
      }
    }
    setSaved(false);
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setIsSaving(true);
    try {
      const body = file
        ? {
            number: trimmed,
            validUntil,
            fileName: file.name.slice(0, 120),
            fileData: await readAsDataUrl(file),
          }
        : { number: trimmed, validUntil };
      const data = await permitApi.save(body);
      setPermit(data.permit);
      setFile(null);
      setSaved(true);
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : "Could not save your permit. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Your account</h1>
          <p>
            {user?.name} · {user?.email}
          </p>
        </div>
      </div>

      <h2 className="section-title">Disabled-parking permit</h2>
      {isLoading ? (
        <ListSkeleton label="Loading your permit…" rows={1} />
      ) : loadError ? (
        <div className="err" role="alert">
          <p>{loadError}</p>
          <button type="button" className="btn btn-sm" onClick={retry}>
            Retry
          </button>
        </div>
      ) : (
        <section className="card" aria-label="Disabled-parking permit">
          <form className="form" onSubmit={handleSubmit} noValidate>
            <div className="note" role="note">
              A disabled-parking permit has to be approved by an administrator
              before you can book disabled spots. Saving a new permit sends it
              for approval again.
            </div>
            {permit && (
              <div className="item">
                <div className="grow">
                  <div className="item-t">Permit {permit.number}</div>
                  <div className="item-s">
                    Valid until {permit.validUntil}
                    {permit.hasFile && permit.fileName
                      ? ` · ${permit.fileName}`
                      : ""}
                  </div>
                </div>
                <PermitStatusPill status={permit.status} />
              </div>
            )}
            {saved && (
              <div className="ok-note" role="status">
                Permit saved. An administrator will review it.
              </div>
            )}
            {formError && (
              <div className="err" role="alert">
                {formError}
              </div>
            )}
            <div className="row">
              <div className="field">
                <label htmlFor="permit-number">Permit number</label>
                <input
                  id="permit-number"
                  className="input"
                  value={number}
                  aria-invalid={fieldErrors.number ? true : undefined}
                  onChange={(e) => setNumber(e.target.value)}
                />
                {fieldErrors.number && (
                  <span role="alert" className="field-err">
                    {fieldErrors.number}
                  </span>
                )}
              </div>
              <div className="field">
                <label htmlFor="permit-valid">Valid until</label>
                <input
                  id="permit-valid"
                  className="input"
                  type="date"
                  value={validUntil}
                  aria-invalid={fieldErrors.validUntil ? true : undefined}
                  onChange={(e) => setValidUntil(e.target.value)}
                />
                {fieldErrors.validUntil && (
                  <span role="alert" className="field-err">
                    {fieldErrors.validUntil}
                  </span>
                )}
              </div>
            </div>
            <div className="field">
              <label htmlFor="permit-file">Permit file (optional)</label>
              <input
                id="permit-file"
                className="input"
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                aria-invalid={fieldErrors.file ? true : undefined}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              {fieldErrors.file ? (
                <span role="alert" className="field-err">
                  {fieldErrors.file}
                </span>
              ) : (
                <span className="hint">JPEG, PNG or PDF, up to 1.5 MB.</span>
              )}
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSaving}
            >
              {isSaving
                ? "Saving…"
                : permit
                  ? "Update permit"
                  : "Submit permit"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
