import { type FormEvent, useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { employeeApi } from "../api/employeeApi";
import ActivationLink from "../components/ActivationLink";
import EmployeeEditModal from "../components/EmployeeEditModal";
import Modal from "../components/Modal";
import PermitReview from "../components/PermitReview";
import StatusPill from "../components/StatusPill";
import { useAuth } from "../context/AuthContext";
import type { User } from "../types/auth";
import { TableSkeleton } from "../components/Skeleton";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Employees() {
  const { user: me } = useAuth();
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
    token: string;
    expiresAt: string;
  } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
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

    if (!errors.email && employees.some((e) => e.email === normalizedEmail)) {
      errors.email =
        "Someone with this email is already invited or registered.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(true);
    setInvitation(null);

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
        token: registered.invitation.token,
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

  function closeInvite() {
    if (isSubmitting) return;
    setInviteOpen(false);
    setName("");
    setEmail("");
    setFieldErrors({});
    setFormError(null);
    setInvitationSuccess(null);
    setInvitation(null);
  }

  const editing = employees.find((e) => e.id === editingId) ?? null;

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
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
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
                      <td>
                        <StatusPill status={emp.status} />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label={`Edit ${emp.name}`}
                          onClick={() => setEditingId(emp.id)}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <PermitReview />

      {editing && (
        <EmployeeEditModal
          person={editing}
          isSelf={editing.id === me?.id}
          onClose={() => setEditingId(null)}
          onChanged={(changed) =>
            setEmployees((list) =>
              list.map((e) => (e.id === changed.id ? changed : e)),
            )
          }
          onDeleted={(id) => {
            setEmployees((list) => list.filter((e) => e.id !== id));
            setEditingId(null);
          }}
        />
      )}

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
                <ActivationLink
                  email={invitation.email}
                  token={invitation.token}
                  expiresAt={invitation.expiresAt}
                />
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
