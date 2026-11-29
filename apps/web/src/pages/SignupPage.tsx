import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GradientPillButton } from "../components/GradientPillButton";
import { MeshBackground } from "../components/MeshBackground";
import { WoicelyMark } from "../components/WoicelyMark";
import { useAuth } from "../context/AuthContext";
import { validateEmail, validateName, validatePassword } from "../lib/auth";

export function SignupPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const nameError = validateName(name);
    if (nameError) {
      setError(nameError);
      return;
    }

    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    setIsSubmitting(true);
    try {
      await register(name, email, password);
      navigate("/app", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to create your account.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[var(--public-bg)] text-[var(--public-text)]">
      {/* Drifting ambient mesh gradient */}
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
        <MeshBackground className="h-[680px] w-[680px] max-w-[115vw] opacity-75" />
      </div>

      {/* Top wordmark */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6 sm:px-10">
        <Link
          to="/"
          className="wordmark inline-flex min-h-[44px] items-center text-sm text-white transition-opacity hover:opacity-80"
        >
          WOICELY
        </Link>
      </header>

      {/* Centered glass card */}
      <main className="relative z-10 flex flex-1 items-center justify-center px-6 pb-16 pt-4">
        <section className="w-full max-w-md rounded-3xl border border-[var(--public-border)] bg-[var(--public-surface)]/80 p-8 shadow-2xl backdrop-blur-xl sm:p-10">
          <div className="mb-7 flex flex-col items-center text-center">
            <WoicelyMark className="mb-5 h-auto w-28" animate={false} />
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Let&apos;s get started.
            </h1>
            <p className="mt-2 text-sm text-[var(--public-muted)]">
              Create your account and start talking.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="signup-name"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.16em] text-[var(--public-muted)]"
              >
                Name
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Alex Rivera"
                className="min-h-[46px] w-full rounded-2xl border border-[var(--public-border)] bg-[var(--public-bg)]/80 px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="signup-email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.16em] text-[var(--public-muted)]"
              >
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="min-h-[46px] w-full rounded-2xl border border-[var(--public-border)] bg-[var(--public-bg)]/80 px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="signup-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.16em] text-[var(--public-muted)]"
              >
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimum 8 characters"
                className="min-h-[46px] w-full rounded-2xl border border-[var(--public-border)] bg-[var(--public-bg)]/80 px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-zinc-500">
                Must be at least 8 characters.
              </p>
            </div>

            <div className="pt-2">
              <GradientPillButton
                type="submit"
                disabled={isSubmitting}
                className="w-full"
              >
                {isSubmitting ? "CREATING ACCOUNT..." : "CREATE ACCOUNT"}
              </GradientPillButton>
            </div>
          </form>

          <p className="mt-7 text-center text-sm text-[var(--public-muted)]">
            Already have an account?{" "}
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center font-medium text-white underline underline-offset-4 transition-opacity hover:opacity-80"
            >
              Log in
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
