import { useState } from "react";
import { ApiError } from "../api/client";
import { employeeApi } from "../api/employeeApi";
import type { Role, User } from "../types/auth";
import ActivationLink from "./ActivationLink";
import Modal from "./Modal";
import StatusPill from "./StatusPill";

type EmployeeEditModalProps = {
  person: User;
  /** True for the signed-in admin: their own access cannot be changed here. */
  isSelf: boolean;
  onClose: () => void;
  onChanged: (person: User) => void;
  onDeleted: (id: string) => void;
};

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

/** Everything an admin can do with one person: role, access, a new link, delete. */
export default function EmployeeEditModal({
  person,
  isSelf,
  onClose,
  onChanged,
  onDeleted,
}: EmployeeEditModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ token: string; expiresAt: string } | null>(
    null,
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const pending = person.status === "pending";

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(messageOf(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  const changeRole = (role: Role) =>
    run(async () => {
      const { employee } = await employeeApi.update(person.id, { role });
      onChanged(employee);
    }, "Could not change the role. Please try again.");

  const toggleAccess = () =>
    run(async () => {
      const { employee } = await employeeApi.update(person.id, {
        status: person.status === "disabled" ? "active" : "disabled",
      });
      onChanged(employee);
    }, "Could not change access. Please try again.");

  const approve = () =>
    run(async () => {
      const { employee } = await employeeApi.update(person.id, {
        status: "active",
      });
      onChanged(employee);
    }, "Could not approve this account. Please try again.");

  const createLink = () =>
    run(async () => {
      const { invitation } = await employeeApi.newInvitation(person.id);
      setLink(invitation);
    }, "Could not create a new link. Please try again.");

  const remove = () =>
    run(async () => {
      await employeeApi.remove(person.id);
      onDeleted(person.id);
    }, "Could not delete this person. Please try again.");

  return (
    <Modal title="Edit person" onClose={onClose} busy={busy}>
      <div className="modal-b">
        <div>
          <b>{person.name}</b>
          <div className="small muted wrap">{person.email}</div>
          <div>
            <StatusPill status={person.status} />
          </div>
        </div>

        {error && (
          <div className="err" role="alert">
            {error}
          </div>
        )}

        {isSelf && (
          <div className="note" role="note">
            This is you. You cannot change your own role or access.
          </div>
        )}

        <div className="field">
          <span id="role-label" className="label">
            Role
          </span>
          <div className="seg" role="group" aria-labelledby="role-label">
            <button
              type="button"
              aria-pressed={person.role === "user"}
              disabled={busy || isSelf || person.role === "user"}
              onClick={() => changeRole("user")}
            >
              User
            </button>
            <button
              type="button"
              aria-pressed={person.role === "admin"}
              disabled={busy || isSelf || person.role === "admin"}
              onClick={() => changeRole("admin")}
            >
              Administrator
            </button>
          </div>
        </div>

        {pending ? (
          <div className="field">
            <span className="label">Activation link</span>
            <p className="small muted">
              This person has not activated yet. Creating a new link replaces
              the old one. If they signed up themselves, approve the account
              instead.
            </p>
            <div className="row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={approve}
              >
                Approve
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={createLink}
              >
                {link ? "Create another link" : "Create new link"}
              </button>
            </div>
            {link && (
              <ActivationLink
                key={link.token}
                email={person.email}
                token={link.token}
                expiresAt={link.expiresAt}
              />
            )}
          </div>
        ) : (
          <div className="field">
            <span className="label">Access</span>
            <p className="small muted">
              {person.status === "disabled"
                ? "This person cannot sign in."
                : "Disabling blocks sign-in at once. Bookings and history are kept."}
            </p>
            <div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy || isSelf}
                onClick={toggleAccess}
              >
                {person.status === "disabled"
                  ? "Enable access"
                  : "Disable access"}
              </button>
            </div>
          </div>
        )}

        <div className="field">
          <span className="label">Delete</span>
          {confirmingDelete ? (
            <>
              <p className="small">
                Delete <b>{person.name}</b> for good? This cannot be undone.
                People with vehicles or bookings cannot be deleted; disable them
                instead.
              </p>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={busy}
                  onClick={remove}
                >
                  Yes, delete
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => setConfirmingDelete(false)}
                >
                  Keep
                </button>
              </div>
            </>
          ) : (
            <div>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busy || isSelf}
                onClick={() => setConfirmingDelete(true)}
              >
                Delete person
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="modal-f">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
