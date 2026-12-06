import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { authApi } from "../api/authApi";
import { ApiError } from "../api/client";
import Icon from "../components/Icon";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FieldErrors = {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

function getUtf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

function validate(
  name: string,
  email: string,
  password: string,
  confirmPassword: string,
): FieldErrors {
  const errors: FieldErrors = {};
  if (name.length < 2 || name.length > 150) {
    errors.name = "Full name must be 2 to 150 characters.";
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    errors.email = "Enter a valid work email.";
  }
  if (password.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  } else if (getUtf8ByteLength(password) > 72) {
    errors.password = "Password cannot exceed 72 bytes.";
  }
  if (password !== confirmPassword) {
    errors.confirmPassword = "Passwords do not match.";
  }
  return errors;
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        P
      </span>
      GaŤe Parking
    </div>
  );
}

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  if (isSuccess) {
    return (
      <div className="auth">
        <Brand />
        <div className="auth-card">
          <div className="success">
            <span className="ok">
              <Icon name="check" />
            </span>
            <h1>Request sent</h1>
            <div className="ok-note" role="status">
              <p>
                Your account has been created. An administrator must approve it
                before you can sign in.
              </p>
            </div>
          </div>
          <Link to="/login" className="btn btn-primary btn-lg btn-block">
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  function clear(field: keyof FieldErrors) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formError) setFormError("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const errors = validate(
      trimmedName,
      trimmedEmail,
      password,
      confirmPassword,
    );
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setFormError("");
    setIsSubmitting(true);
    try {
      await authApi.register({
        name: trimmedName,
        email: trimmedEmail,
        password,
      });
      setPassword("");
      setConfirmPassword("");
      setIsSuccess(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setFormError("An account with this email already exists.");
      } else if (err instanceof ApiError && err.status === 429) {
        setFormError("Too many attempts, try again later.");
      } else if (err instanceof ApiError && err.status === 400) {
        setFormError("Check your details and try again. " + err.message);
      } else if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError("Something went wrong. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="auth">
      <Brand />
      <form className="auth-card" onSubmit={handleSubmit} noValidate>
        <div>
          <h1>Create an account</h1>
          <p className="muted">An administrator approves new accounts.</p>
        </div>
        {formError && (
          <div className="err" role="alert">
            {formError}
          </div>
        )}
        <div className="field">
          <label htmlFor="register-name">Full name</label>
          <input
            id="register-name"
            className="input"
            autoComplete="name"
            required
            aria-invalid={fieldErrors.name ? true : undefined}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clear("name");
            }}
          />
          {fieldErrors.name && (
            <span role="alert" className="field-err">
              {fieldErrors.name}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor="register-email">Work email</label>
          <input
            id="register-email"
            className="input"
            type="email"
            autoComplete="email"
            required
            aria-invalid={fieldErrors.email ? true : undefined}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clear("email");
            }}
          />
          {fieldErrors.email && (
            <span role="alert" className="field-err">
              {fieldErrors.email}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor="register-password">Password</label>
          <input
            id="register-password"
            className="input"
            type="password"
            autoComplete="new-password"
            required
            aria-describedby="register-password-hint"
            aria-invalid={fieldErrors.password ? true : undefined}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              clear("password");
            }}
          />
          <span id="register-password-hint" className="hint">
            At least 8 characters and at most 72 bytes.
          </span>
          {fieldErrors.password && (
            <span role="alert" className="field-err">
              {fieldErrors.password}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor="register-confirm">Repeat password</label>
          <input
            id="register-confirm"
            className="input"
            type="password"
            autoComplete="new-password"
            required
            aria-invalid={fieldErrors.confirmPassword ? true : undefined}
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              clear("confirmPassword");
            }}
          />
          {fieldErrors.confirmPassword && (
            <span role="alert" className="field-err">
              {fieldErrors.confirmPassword}
            </span>
          )}
        </div>
        <button
          type="submit"
          className="btn btn-primary btn-lg btn-block"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Creating account…" : "Create account"}
        </button>
        <p className="faint small auth-foot">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
