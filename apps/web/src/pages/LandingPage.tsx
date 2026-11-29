import { Link } from "react-router-dom";
import { GradientPillLink } from "../components/GradientPillButton";
import { MeshBackground } from "../components/MeshBackground";
import { Reveal } from "../components/Reveal";
import { WoicelyMark } from "../components/WoicelyMark";

const HOW_IT_WORKS_STEPS = [
  {
    title: "Tap the mic.",
    description: "Open your hub and start speaking whenever a thought hits.",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6 text-white"
      >
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <path d="M12 19v3" />
      </svg>
    ),
  },
  {
    title: "Say what you need.",
    description: "Talk naturally. Woicely routes your voice to the right mind.",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6 text-white"
      >
        <path d="M4 10v4" />
        <path d="M8 7v10" />
        <path d="M12 4v16" />
        <path d="M16 7v10" />
        <path d="M20 10v4" />
      </svg>
    ),
  },
  {
    title: "Done.",
    description: "Review, confirm, and move on with your day in seconds.",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6 text-white"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
];

const PLACEHOLDER_ASSISTANTS = [
  {
    label: "Assistant 01",
    title: "Capture & Structure",
    summary:
      "Turn quick spoken thoughts into clean, organized output without typing.",
  },
  {
    label: "Assistant 02",
    title: "Guided Workflows",
    summary:
      "Handle everyday requests by voice with clear confirmation before saving.",
  },
  {
    label: "Assistant 03",
    title: "Across Languages",
    summary:
      "Switch smoothly between languages so conversations always feel natural.",
  },
  {
    label: "Assistant 04",
    title: "Room to Grow",
    summary:
      "New voice-first assistants snap right into your hub as your needs expand.",
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[var(--public-bg)] text-[var(--public-text)]">
      {/* Top Navigation */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6 sm:px-10">
        <Link
          to="/"
          className="wordmark inline-flex min-h-[44px] items-center text-sm text-white transition-opacity hover:opacity-80"
        >
          WOICELY
        </Link>

        <nav className="flex items-center">
          <Link
            to="/login"
            className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--public-border)] px-5 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--public-muted)] transition-colors hover:border-white/25 hover:text-white"
          >
            LOG IN
          </Link>
        </nav>
      </header>

      {/* Hero Section */}
      <main className="mx-auto w-full max-w-6xl px-6 sm:px-10">
        <section className="grid min-h-[calc(100vh-108px)] items-center gap-12 py-8 lg:grid-cols-2 lg:gap-8 lg:py-12">
          {/* Left: Headline, copy, CTA */}
          <div className="flex flex-col items-start text-left">
            <h1 className="font-display text-5xl font-extrabold leading-[1.03] tracking-tight text-white sm:text-6xl lg:text-[4.5rem]">
              <span
                className="hero-word"
                style={{ animationDelay: "40ms" }}
              >
                Just
              </span>{" "}
              <span
                className="hero-word hero-gradient-word"
                style={{ animationDelay: "150ms" }}
              >
                say
              </span>{" "}
              <span
                className="hero-word"
                style={{ animationDelay: "260ms" }}
              >
                it.
              </span>
            </h1>

            <p
              className="hero-word mt-6 max-w-md text-lg leading-relaxed text-[var(--public-muted)] sm:text-xl"
              style={{ animationDelay: "360ms" }}
            >
              Woicely is your voice, put to work.
            </p>

            <div
              className="hero-word mt-10 flex w-full flex-col items-start sm:w-auto"
              style={{ animationDelay: "450ms" }}
            >
              <GradientPillLink to="/signup" className="w-full sm:w-auto">
                SIGN UP
              </GradientPillLink>
            </div>
          </div>

          {/* Right: Live mesh gradient + animated inline SVG logo */}
          <div className="relative mx-auto flex aspect-square w-full max-w-[480px] items-center justify-center">
            <MeshBackground className="absolute inset-0 rounded-full" />
            <div className="relative z-10 flex w-[76%] items-center justify-center">
              <WoicelyMark className="h-auto w-full drop-shadow-[0_12px_32px_rgba(0,0,0,0.45)]" />
            </div>
          </div>
        </section>

        {/* Section 1: How it works */}
        <section className="border-t border-[var(--public-border)] py-24 sm:py-28">
          <Reveal>
            <div className="mb-12 max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--public-muted)]">
                How it works
              </p>
              <h2 className="font-display mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Three steps from thought to action.
              </h2>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {HOW_IT_WORKS_STEPS.map((step, index) => (
                <div
                  key={step.title}
                  className="rounded-3xl border border-[var(--public-border)] bg-[var(--public-surface)] p-7 transition-transform duration-300 hover:-translate-y-1"
                >
                  <div className="mb-6 flex items-center justify-between">
                    <div
                      className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--public-border)]"
                      style={{
                        background:
                          "linear-gradient(145deg, rgba(98,48,224,0.22), rgba(54,214,158,0.16))",
                      }}
                    >
                      {step.icon}
                    </div>
                    <span className="text-xs font-semibold tracking-[0.2em] text-[var(--public-muted)]">
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-bold text-white">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[var(--public-muted)]">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </Reveal>
        </section>

        {/* Section 2: Your assistants (generic glass cards) */}
        <section className="border-t border-[var(--public-border)] py-24 sm:py-28">
          <Reveal>
            <div className="mb-12 max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--public-muted)]">
                Your assistants
              </p>
              <h2 className="font-display mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                One hub, many voices.
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {PLACEHOLDER_ASSISTANTS.map((card) => (
                <div
                  key={card.label}
                  className="flex flex-col justify-between rounded-3xl border border-[var(--public-border)] bg-[var(--public-surface)]/80 p-6 backdrop-blur-md transition-transform duration-300 hover:-translate-y-1"
                >
                  <div>
                    <div className="mb-5 flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--public-muted)]">
                        {card.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: "var(--brand-gradient)" }}
                      />
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">
                      {card.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[var(--public-muted)]">
                      {card.summary}
                    </p>
                  </div>

                  <div className="mt-6 h-1 w-10 rounded-full bg-white/10" />
                </div>
              ))}
            </div>
          </Reveal>
        </section>

        {/* Section 3: Final CTA */}
        <section className="border-t border-[var(--public-border)] py-24 text-center sm:py-32">
          <Reveal className="mx-auto flex max-w-xl flex-col items-center">
            <h2 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              Ready when you are.
            </h2>
            <p className="mt-4 text-base text-[var(--public-muted)]">
              Create your account and bring every voice workflow into one calm
              space.
            </p>
            <div className="mt-9 w-full sm:w-auto">
              <GradientPillLink to="/signup" className="w-full sm:w-auto">
                SIGN UP
              </GradientPillLink>
            </div>
          </Reveal>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--public-border)]">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-8 sm:px-10">
          <span className="wordmark text-xs text-white">WOICELY</span>
          <span className="text-xs text-[var(--public-muted)]">
            Voice, put to work.
          </span>
        </div>
      </footer>
    </div>
  );
}
