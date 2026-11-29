import { Link } from "react-router-dom";
import { GradientPillLink } from "../components/GradientPillButton";
import { MeshBackground } from "../components/MeshBackground";

export function NotFoundPage() {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[var(--public-bg)] text-[var(--public-text)]">
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
        <MeshBackground className="h-[600px] w-[600px] max-w-[110vw] opacity-55" />
      </div>

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6 sm:px-10">
        <Link
          to="/"
          className="wordmark inline-flex min-h-[44px] items-center text-sm text-white transition-opacity hover:opacity-80"
        >
          WOICELY
        </Link>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-20 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[var(--public-muted)]">
          404
        </p>
        <h1 className="font-display mt-3 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
          Page not found.
        </h1>
        <p className="mt-4 max-w-md text-base text-[var(--public-muted)]">
          The page you&apos;re looking for isn&apos;t here. Head back to the
          start and we&apos;ll take it from there.
        </p>
        <div className="mt-9">
          <GradientPillLink to="/">BACK HOME</GradientPillLink>
        </div>
      </main>
    </div>
  );
}
