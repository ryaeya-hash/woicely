/**
 * Client-persisted Notebook folders and automatic page-number tracking
 * layered cleanly over NoteBloom's user-scoped notes API.
 */

import type { NoteBloomTheme } from "./notebloomVoiceParser.ts";

export interface NotebookCatalogState {
  notebooks: string[];
  activeNotebook: string;
  /** Maps persisted note id (as string) -> notebook name & sequential page number. */
  noteMeta: Record<string, { notebook: string; pageNumber: number }>;
  /** Tracks selected book/page theme per notebook name. */
  notebookThemes?: Record<string, NoteBloomTheme>;
}

export const DEFAULT_NOTEBOOK_NAME = "Book 1";

function storageKey(userName?: string | null): string {
  const scope = (userName || "default").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_") || "default";
  return `woicely_notebloom_notebooks_${scope}`;
}

export function loadNotebookCatalog(userName?: string | null): NotebookCatalogState {
  const fallback: NotebookCatalogState = {
    notebooks: [DEFAULT_NOTEBOOK_NAME],
    activeNotebook: DEFAULT_NOTEBOOK_NAME,
    noteMeta: {},
    notebookThemes: {},
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey(userName));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<NotebookCatalogState>;
    const notebooks = Array.isArray(parsed.notebooks)
      ? Array.from(
          new Set(
            parsed.notebooks
              .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
              .map((item) => item.trim()),
          ),
        )
      : [DEFAULT_NOTEBOOK_NAME];
    if (notebooks.length === 0) notebooks.push(DEFAULT_NOTEBOOK_NAME);
    const activeNotebook =
      typeof parsed.activeNotebook === "string" && notebooks.includes(parsed.activeNotebook)
        ? parsed.activeNotebook
        : notebooks[0];
    const noteMeta: Record<string, { notebook: string; pageNumber: number }> = {};
    if (parsed.noteMeta && typeof parsed.noteMeta === "object") {
      for (const [id, meta] of Object.entries(parsed.noteMeta)) {
        if (
          meta &&
          typeof meta.notebook === "string" &&
          meta.notebook.trim() &&
          typeof meta.pageNumber === "number" &&
          Number.isFinite(meta.pageNumber) &&
          meta.pageNumber >= 1
        ) {
          noteMeta[id] = {
            notebook: meta.notebook.trim(),
            pageNumber: Math.floor(meta.pageNumber),
          };
        }
      }
    }
    const notebookThemes: Record<string, NoteBloomTheme> = {};
    if (parsed.notebookThemes && typeof parsed.notebookThemes === "object") {
      for (const [nb, theme] of Object.entries(parsed.notebookThemes)) {
        if (
          nb.trim() &&
          (theme === "floral" || theme === "hearts" || theme === "lavender" || theme === "sage" || theme === "classic")
        ) {
          notebookThemes[nb.trim()] = theme;
        }
      }
    }
    return { notebooks, activeNotebook, noteMeta, notebookThemes };
  } catch {
    return fallback;
  }
}

export function saveNotebookCatalog(
  state: NotebookCatalogState,
  userName?: string | null,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(userName), JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

export function getNextPageNumberForNotebook(
  catalog: NotebookCatalogState,
  notebookName: string,
  knownNoteIds: number[],
): number {
  let maxPage = 0;
  for (const noteId of knownNoteIds) {
    const meta = catalog.noteMeta[String(noteId)];
    const belongsToNotebook = meta ? meta.notebook === notebookName : notebookName === DEFAULT_NOTEBOOK_NAME;
    if (belongsToNotebook && meta?.pageNumber) {
      maxPage = Math.max(maxPage, meta.pageNumber);
    }
  }
  const matchingNotes = knownNoteIds.filter((noteId) => {
    const meta = catalog.noteMeta[String(noteId)];
    return meta ? meta.notebook === notebookName : notebookName === DEFAULT_NOTEBOOK_NAME;
  });
  return Math.max(maxPage, matchingNotes.length) + 1;
}
