import { type FormEvent, useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { employeeApi } from "../api/employeeApi";
import Modal from "../components/Modal";
import type { User } from "../types/auth";
import { TableSkeleton } from "../components/Skeleton";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export default function Employees() {
  const [employees, setEmployees] = useState<User[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Registration form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [invitationSuccess, setInvitationSuccess] = useState<string | null>(
    null,
  );

  // The activation link of the employee registered last. The server shows the
  // token only once, so it lives here until the modal is closed.
  const [invitation, setInvitation] = useState<{
    email: string;
    activationUrl: string;
    expiresAt: string;
  } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    employeeApi.list().then(
      (data) => {
        if (!ignore) {
          setEmployees(data.employees);
          setIsLoadingList(false);
        }
      },
      (err: unknown) => {
        if (!ignore) {
          if (err instanceof ApiError) {
            setListError(err.message);
          } else {
            setListError("Failed to load employees. Please try again.");
          }
          setIsLoadingList(false);
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadKey]);

  function handleRetryList() {
    setListError(null);
    setIsLoadingList(true);
    setReloadKey((k) => k + 1);
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    const errors: { name?: string; email?: string } = {};

    if (trimmedName.length < 2 || trimmedName.length > 150) {
      errors.name = "Name must be between 2 and 150 characters.";
    }

    if (
      !normalizedEmail ||
      normalizedEmail.length > 254 ||
      !EMAIL_PATTERN.test(normalizedEmail)
    ) {
      errors.email = "Please enter a valid email address.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(true);
    setInvitation(null);
    setCopyFeedback(null);

    try {
      const registered = await employeeApi.register({
        name: trimmedName,
        email: normalizedEmail,
      });

      // Clear input fields and record successful registration
      setName("");
      setEmail("");
      setInvitation({
        email: normalizedEmail,
        activationUrl: `${window.location.origin}/activate?token=${registered.invitation.token}`,
        expiresAt: registered.invitation.expiresAt,
      });
      setInvitationSuccess(
        `Employee ${trimmedName} registered and awaiting activation.`,
      );

      // Refresh employee list; if list refresh fails, retain invitation success
      try {
        const data = await employeeApi.list();
        setEmployees(data.employees);
      } catch {
        setListError(
          "Failed to refresh employee list. The employee was registered.",
        );
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setFormError("An employee with this email is already registered.");
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError("Failed to register employee. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopyLink() {
    if (!invitation) return;
    try {
      await navigator.clipboard.writeText(invitation.activationUrl);
      setCopyFeedback("Activation link copied to clipboard!");
    } catch {
      setCopyFeedback(
        "Could not copy automatically. Please copy the URL manually.",
      );
    }
  }

  function closeInvite() {
    if (isSubmitting) return;
    setInviteOpen(false);
    setName("");
    setEmail("");
    setFieldErrors({});
    setFormError(null);
    setInvitationSuccess(null);
    setInvitation(null);
    setCopyFeedback(null);
  }

  function renderStatusBadge(status: User["status"]) {
    switch (status) {
      case "pending":
        return <span className="pill amber">Awaiting activation</span>;
      case "active":
        return <span className="pill green">Active</span>;
      case "disabled":
        return <span className="pill gray">Disabled</span>;
    }
  }

  return (
    <>
      <div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setInviteOpen(true)}
        >
          Invite someone
        </button>
      </div>

      <section aria-label="Employees">
        {isLoadingList ? (
          <TableSkeleton label="Loading employees…" />
        ) : listError ? (
          <div className="err" role="alert">
            <p>{listError}</p>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleRetryList}
            >
              Retry
            </button>
          </div>
        ) : employees.length === 0 ? (
          <div className="card">
            <div className="empty">
              <h3>No employees registered yet.</h3>
            </div>
          </div>
        ) : (
          <div className="card">
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Role</th>
                    <th scope="col">Access</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((emp) => (
                    <tr key={emp.id}>
                      <td>
                        <b>{emp.name}</b>
                        <div className="sub">{emp.email}</div>
                      </td>
                      <td>{emp.role === "admin" ? "Administrator" : "User"}</td>
                      <td>{renderStatusBadge(emp.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {inviteOpen && (
        <Modal title="Invite someone" onClose={closeInvite} busy={isSubmitting}>
          <form className="form" onSubmit={handleRegister} noValidate>
            <div className="modal-b">
              {invitationSuccess && (
                <div className="ok-note" role="status">
                  {invitationSuccess}
                </div>
              )}

              {formError && (
                <div className="err" role="alert">
                  {formError}
                </div>
              )}

              <div className="field">
                <label htmlFor="employee-name">Full name</label>
                <input
                  id="employee-name"
                  className="input"
                  type="text"
                  required
                  autoFocus
                  aria-invalid={fieldErrors.name ? true : undefined}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErrors.name) {
                      setFieldErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                />
                {fieldErrors.name && (
                  <span role="alert" className="field-err">
                    {fieldErrors.name}
                  </span>
                )}
              </div>

              <div className="field">
                <label htmlFor="employee-email">Work email</label>
                <input
                  id="employee-email"
                  className="input"
                  type="email"
                  required
                  aria-invalid={fieldErrors.email ? true : undefined}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        email: undefined,
                      }));
                    }
                  }}
                />
                {fieldErrors.email && (
                  <span role="alert" className="field-err">
                    {fieldErrors.email}
                  </span>
                )}
              </div>

              {invitation && (
                <div className="note form" data-testid="invitation-link">
                  <h3 className="item-t">Activation link</h3>
                  <p className="small">
                    No email is sent. Copy this link and give it to{" "}
                    <strong>{invitation.email}</strong>. It works once and is
                    shown only now, so copy it before you close this window.
                  </p>
                  <p className="small">
                    {isSafeUrl(invitation.activationUrl) ? (
                      <a
                        href={invitation.activationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {invitation.activationUrl}
                      </a>
                    ) : (
                      <code>{invitation.activationUrl}</code>
                    )}
                  </p>
                  <p className="small muted">
                    Expires: {new Date(invitation.expiresAt).toLocaleString()}
                  </p>
                  <div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleCopyLink}
                    >
                      Copy link
                    </button>
                  </div>
                  {copyFeedback && (
                    <p role="status" className="small">
                      {copyFeedback}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="modal-f">
              <button
                type="button"
                className="btn"
                onClick={closeInvite}
                disabled={isSubmitting}
              >
                {invitationSuccess ? "Done" : "Cancel"}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Registering…" : "Create invitation"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
