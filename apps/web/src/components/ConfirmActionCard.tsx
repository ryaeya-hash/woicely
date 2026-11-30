import { useEffect, useState } from "react";
import type { ActionFieldSchema, PendingAction } from "../lib/chat";

interface ConfirmActionCardProps {
  action: PendingAction;
  busy: boolean;
  error?: string | null;
  onConfirm: (
    actionId: number,
    editedArguments?: Record<string, unknown>,
  ) => Promise<boolean>;
  onCancel: (actionId: number) => Promise<boolean>;
}

function formatPlainValue(value: unknown): string {
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  if (value === null || value === undefined) {
    return "—";
  }
  if (typeof value === "string") {
    return value;
  }
  return String(value);
}

function humanizeKey(key: string): string {
  const spaced = key.replace(/_/g, " ").trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : key;
}

function buildFieldList(action: PendingAction): ActionFieldSchema[] {
  if (action.fields && action.fields.length > 0) {
    return action.fields;
  }
  return Object.entries(action.arguments).map(([key, value]) => ({
    name: key,
    label: humanizeKey(key),
    type:
      typeof value === "boolean"
        ? "boolean"
        : typeof value === "number"
          ? Number.isInteger(value)
            ? "integer"
            : "number"
          : "string",
    required: true,
    description: null,
  }));
}

function statusSummaryLabel(action: PendingAction): string | null {
  if (action.status === "confirmed") {
    const resultMsg = action.result?.message;
    if (typeof resultMsg === "string" && resultMsg.trim()) {
      return resultMsg.trim();
    }
    return "Saved";
  }
  if (action.status === "cancelled") {
    return "Cancelled";
  }
  if (action.status === "expired") {
    return "Expired";
  }
  if (action.status === "failed") {
    return "Failed";
  }
  return null;
}

/**
 * Mobile-friendly inline confirmation card rendered inside chat when a tool
 * requires user approval before executing.
 */
export function ConfirmActionCard({
  action,
  busy,
  error,
  onConfirm,
  onCancel,
}: ConfirmActionCardProps) {
  const [editing, setEditing] = useState(false);
  const [draftArgs, setDraftArgs] = useState<Record<string, unknown>>(
    () => ({ ...action.arguments }),
  );
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setDraftArgs({ ...action.arguments });
    if (action.status !== "pending") {
      setEditing(false);
    }
  }, [action.arguments, action.id, action.status]);

  const fields = buildFieldList(action);
  // The server decides whether an action is pending or expired; never compute
  // expiry against the browser clock.
  const isPending = action.status === "pending";
  const resolvedLabel = statusSummaryLabel(action);
  const displayError = localError ?? error ?? null;

  async function handleConfirmSubmit() {
    setLocalError(null);
    if (!editing) {
      await onConfirm(action.id);
      return;
    }

    const parsed: Record<string, unknown> = {};
    for (const field of fields) {
      const raw = draftArgs[field.name];
      if (field.type === "boolean") {
        parsed[field.name] = Boolean(raw);
      } else if (field.type === "integer" || field.type === "number") {
        const textVal = String(raw ?? "").trim();
        if (!textVal) {
          if (field.required) {
            setLocalError(`${field.label} is required.`);
            return;
          }
          continue;
        }
        const num = Number(textVal);
        if (
          Number.isNaN(num) ||
          (field.type === "integer" && !Number.isInteger(num))
        ) {
          setLocalError(`${field.label} must be a valid ${field.type}.`);
          return;
        }
        parsed[field.name] = num;
      } else {
        const strVal = String(raw ?? "").trim();
        if (field.required && !strVal) {
          setLocalError(`${field.label} cannot be empty.`);
          return;
        }
        parsed[field.name] = String(raw ?? "");
      }
    }

    const ok = await onConfirm(action.id, parsed);
    if (ok) {
      setEditing(false);
    }
  }

  return (
    <div
      className="theme-transition my-2 rounded-2xl border p-5 shadow-sm sm:p-6"
      style={{
        borderColor: "color-mix(in srgb, var(--accent) 42%, var(--border))",
        backgroundColor: "color-mix(in srgb, var(--accent) 9%, var(--surface))",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full"
            style={{
              background:
                "linear-gradient(135deg, var(--accent), var(--accent-2))",
            }}
          />
          <h4 className="font-display text-lg font-bold text-[var(--text)]">
            {action.title}
          </h4>
        </div>

        <span
          className="rounded-full px-3 py-1 text-xs font-semibold sm:text-sm"
          style={
            action.status === "confirmed"
              ? {
                  color: "var(--accent-2)",
                  backgroundColor:
                    "color-mix(in srgb, var(--accent-2) 18%, transparent)",
                }
              : isPending
                ? {
                    color: "var(--accent)",
                    backgroundColor:
                      "color-mix(in srgb, var(--accent) 16%, transparent)",
                  }
                : {
                    color: "var(--text-muted)",
                    backgroundColor:
                      "color-mix(in srgb, var(--text-muted) 16%, transparent)",
                  }
          }
        >
          {resolvedLabel ?? "Confirm action"}
        </span>
      </div>

      {/* Details or Edit Inputs */}
      {!editing ? (
        <dl className="mt-3.5 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/65 px-4 py-3.5 text-base">
          {fields.map((field) => (
            <div key={field.name} className="space-y-0.5">
              <dt className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                {field.label}
              </dt>
              <dd className="whitespace-pre-wrap break-words text-[var(--text)]">
                {formatPlainValue(action.arguments[field.name])}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="mt-3 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/70 p-3.5">
          {fields.map((field) => {
            const value = draftArgs[field.name];
            if (field.type === "boolean") {
              return (
                <label
                  key={field.name}
                  className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-[var(--text)]"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(value)}
                    disabled={busy}
                    onChange={(event) =>
                      setDraftArgs((prev) => ({
                        ...prev,
                        [field.name]: event.target.checked,
                      }))
                    }
                    className="h-5 w-5 accent-[var(--accent)]"
                  />
                  <span>{field.label}</span>
                </label>
              );
            }

            if (field.type === "integer" || field.type === "number") {
              return (
                <label key={field.name} className="block space-y-1">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    {field.label}
                  </span>
                  <input
                    type="number"
                    step={field.type === "integer" ? 1 : "any"}
                    value={String(value ?? "")}
                    disabled={busy}
                    onChange={(event) =>
                      setDraftArgs((prev) => ({
                        ...prev,
                        [field.name]: event.target.value,
                      }))
                    }
                    className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none disabled:cursor-default disabled:opacity-45"
                  />
                </label>
              );
            }

            return (
              <label key={field.name} className="block space-y-1">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  {field.label}
                </span>
                <textarea
                  rows={3}
                  value={String(value ?? "")}
                  disabled={busy}
                  onChange={(event) =>
                    setDraftArgs((prev) => ({
                      ...prev,
                      [field.name]: event.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none disabled:cursor-default disabled:opacity-45"
                />
              </label>
            );
          })}
        </div>
      )}

      {displayError && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          {displayError}
        </p>
      )}

      {isPending && (
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirmSubmit()}
            className="theme-transition min-h-12 flex-1 cursor-pointer rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:cursor-default disabled:opacity-45 sm:flex-none"
            style={{
              background:
                "linear-gradient(135deg, var(--accent), var(--accent-2))",
            }}
          >
            {busy ? "Working..." : editing ? "Save & Confirm" : "Confirm"}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setLocalError(null);
              if (editing) {
                setDraftArgs({ ...action.arguments });
                setEditing(false);
              } else {
                setEditing(true);
              }
            }}
            className="theme-transition min-h-12 cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--bg)]/80 px-5 py-2.5 text-sm font-semibold text-[var(--text)] hover:border-white/30 disabled:cursor-default disabled:opacity-45"
          >
            {editing ? "Reset" : "Edit"}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setLocalError(null);
              void onCancel(action.id);
            }}
            className="theme-transition min-h-12 cursor-pointer rounded-xl border border-[var(--border)] bg-transparent px-5 py-2.5 text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--text)] disabled:cursor-default disabled:opacity-45"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
