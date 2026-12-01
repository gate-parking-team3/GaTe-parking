import { useState } from "react";

function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

type ActivationLinkProps = {
  email: string;
  token: string;
  expiresAt: string;
};

/** The one-time link an admin copies and sends to a person who has not activated yet. */
export default function ActivationLink({
  email,
  token,
  expiresAt,
}: ActivationLinkProps) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const url = `${window.location.origin}/activate?token=${token}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("Activation link copied to clipboard!");
    } catch {
      setFeedback(
        "Could not copy automatically. Please copy the URL manually.",
      );
    }
  }

  return (
    <div className="note form" data-testid="invitation-link">
      <h3 className="item-t">Activation link</h3>
      <p className="small">
        No email is sent. Copy this link and give it to <strong>{email}</strong>
        . It works once. Lost it? Open Edit on their row and create a new one.
      </p>
      <p className="small wrap">
        {isSafeUrl(url) ? (
          <a href={url} target="_blank" rel="noopener noreferrer">
            {url}
          </a>
        ) : (
          <code>{url}</code>
        )}
      </p>
      <p className="small muted">
        Expires: {new Date(expiresAt).toLocaleString()}
      </p>
      <div>
        <button type="button" className="btn btn-sm" onClick={copy}>
          Copy link
        </button>
      </div>
      {feedback && (
        <p role="status" className="small">
          {feedback}
        </p>
      )}
    </div>
  );
}
