import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { AgentSummary } from "../lib/auth";

export type ColorMode = "light" | "dark";

interface ThemeContextValue {
  colorMode: ColorMode;
  toggleColorMode: () => void;
  setAgentTheme: (agent: AgentSummary | null) => void;
}

const THEME_STORAGE_KEY = "woicely_color_mode";
const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialColorMode(): ColorMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      return saved;
    }
    if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
  } catch {
    // Fall back to light mode when storage or matchMedia is unavailable.
  }
  return "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [colorMode, setColorMode] = useState<ColorMode>(readInitialColorMode);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", colorMode === "dark");
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, colorMode);
    } catch {
      // Ignore storage write failures.
    }
  }, [colorMode]);

  const toggleColorMode = useCallback(() => {
    setColorMode((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  const setAgentTheme = useCallback((agent: AgentSummary | null) => {
    const rootStyle = document.documentElement.style;
    if (!agent) {
      rootStyle.removeProperty("--accent");
      rootStyle.removeProperty("--accent-2");
      rootStyle.removeProperty("--orb");
      return;
    }
    rootStyle.setProperty("--accent", agent.accent);
    rootStyle.setProperty("--accent-2", agent.gradient[1] ?? agent.accent);
    rootStyle.setProperty("--orb", agent.orb);
  }, []);

  return (
    <ThemeContext.Provider
      value={{ colorMode, toggleColorMode, setAgentTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used inside ThemeProvider.");
  }
  return context;
}
