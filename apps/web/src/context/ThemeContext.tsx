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
  } catch {
    // Fall back to dark mode matching the base design tokens.
  }
  return "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [colorMode, setColorMode] = useState<ColorMode>(readInitialColorMode);
  const [activeAgent, setActiveAgent] = useState<AgentSummary | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", colorMode === "dark");
    root.classList.toggle("light", colorMode === "light");
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, colorMode);
    } catch {
      // Ignore storage write failures.
    }
  }, [colorMode]);

  useEffect(() => {
    const rootStyle = document.documentElement.style;
    if (!activeAgent) {
      rootStyle.removeProperty("--accent");
      rootStyle.removeProperty("--accent-2");
      rootStyle.removeProperty("--orb");
      return;
    }
    const baseAccent = activeAgent.accent;
    const baseAccent2 = activeAgent.gradient[1] ?? activeAgent.accent;
    if (colorMode === "light") {
      // Keep Day (light) mode colours bright and vibrant when the user toggles Day mode.
      rootStyle.setProperty(
        "--accent",
        `color-mix(in srgb, ${baseAccent} 78%, ${activeAgent.gradient[0]})`,
      );
      rootStyle.setProperty("--accent-2", baseAccent2);
    } else {
      rootStyle.setProperty("--accent", baseAccent);
      rootStyle.setProperty("--accent-2", baseAccent2);
    }
    rootStyle.setProperty("--orb", activeAgent.orb);
  }, [activeAgent, colorMode]);

  const toggleColorMode = useCallback(() => {
    setColorMode((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  const setAgentTheme = useCallback((agent: AgentSummary | null) => {
    setActiveAgent(agent);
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
