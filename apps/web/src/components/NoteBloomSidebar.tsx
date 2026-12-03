import { useState } from "react";
import {
  NOTEBOOK_SIZE_OPTIONS,
  type NotebookSizeId,
} from "../lib/notebloomNotebooks";
import type { NoteBloomTheme } from "../lib/notebloomVoiceParser";

export interface SidebarNoteItem {
  id: number;
  title: string;
  updated_at: string;
  notebook: string;
  pageNumber: number;
}

interface NoteBloomSidebarProps {
  notebooks: string[];
  activeNotebook: string;
  activeNoteId: number;
  notes: SidebarNoteItem[];
  favoriteNoteIds: number[];
  favoriteFolders: string[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNewNote: () => void;
  onNewPageInFolder?: (notebook: string) => void;
  onSelectNote: (noteId: number) => void;
  onSelectNotebook: (notebook: string) => void;
  onCreateFolder: (name: string, theme: NoteBloomTheme, size: NotebookSizeId) => void;
  onToggleFavoriteNote: (noteId: number) => void;
  onToggleFavoriteFolder: (notebook: string) => void;
  onDeleteFolder?: (notebook: string) => void;
  themes: readonly { id: NoteBloomTheme; name: string }[];
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      className="h-3.5 w-3.5"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

/**
 * Minimal Notion-inspired NoteBloom sidebar:
 * Prominent New Note button, search filter, Favourites, Recent Notes, and Folders.
 */
export function NoteBloomSidebar({
  notebooks,
  activeNotebook,
  activeNoteId,
  notes,
  favoriteNoteIds,
  favoriteFolders,
  searchQuery,
  onSearchChange,
  onNewNote,
  onNewPageInFolder,
  onSelectNote,
  onSelectNotebook,
  onCreateFolder,
  onToggleFavoriteNote,
  onToggleFavoriteFolder,
  onDeleteFolder,
  themes,
}: NoteBloomSidebarProps) {
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderTheme, setFolderTheme] = useState<NoteBloomTheme>("classic");
  const [folderSize, setFolderSize] = useState<NotebookSizeId>("college");

  const query = searchQuery.trim().toLowerCase();

  const sortedNotes = [...notes].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
  );

  const matchingNotes = query
    ? sortedNotes.filter(
        (n) =>
          n.title.toLowerCase().includes(query) ||
          n.notebook.toLowerCase().includes(query),
      )
    : sortedNotes;

  const recentNotes = matchingNotes.slice(0, 6);
  const favNotes = matchingNotes.filter((n) => favoriteNoteIds.includes(n.id));
  const favFolders = notebooks.filter(
    (nb) => favoriteFolders.includes(nb) && (!query || nb.toLowerCase().includes(query)),
  );
  const visibleFolders = query
    ? notebooks.filter((nb) => nb.toLowerCase().includes(query))
    : notebooks;

  function submitFolder(e: React.FormEvent) {
    e.preventDefault();
    onCreateFolder(folderName, folderTheme, folderSize);
    setFolderName("");
    setNewFolderOpen(false);
  }

  return (
    <aside className="nb2-sidebar" aria-label="NoteBloom dashboard navigation">
      <button type="button" className="nb2-new-note-btn" onClick={onNewNote}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4 w-4">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span>New Note</span>
      </button>

      <div className="nb2-search-wrap">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          aria-label="Search notes and folders"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search notes or folders..."
        />
      </div>

      {/* Favourites */}
      <div className="nb2-nav-group">
        <div className="nb2-nav-label">Favourites</div>
        {favNotes.length === 0 && favFolders.length === 0 ? (
          <p className="nb2-nav-empty">Star any note or folder to pin it here.</p>
        ) : (
          <ul className="nb2-nav-list">
            {favFolders.map((nb) => (
              <li key={`fav-folder-${nb}`} className="nb2-nav-row">
                <button
                  type="button"
                  className={`nb2-nav-item ${nb === activeNotebook ? "active" : ""}`}
                  onClick={() => onSelectNotebook(nb)}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5 shrink-0">
                    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                  </svg>
                  <span className="nb2-nav-title">{nb}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Unstar ${nb}`}
                  className="nb2-star-btn starred"
                  onClick={() => onToggleFavoriteFolder(nb)}
                >
                  <StarIcon filled />
                </button>
              </li>
            ))}
            {favNotes.map((item) => (
              <li key={`fav-note-${item.id}`} className="nb2-nav-row">
                <button
                  type="button"
                  className={`nb2-nav-item ${item.id === activeNoteId ? "active" : ""}`}
                  onClick={() => onSelectNote(item.id)}
                >
                  <span className="nb2-nav-title">{item.title || "Untitled"}</span>
                  <span className="nb2-nav-meta">{item.notebook}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Unstar ${item.title || "note"}`}
                  className="nb2-star-btn starred"
                  onClick={() => onToggleFavoriteNote(item.id)}
                >
                  <StarIcon filled />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Recent Notes */}
      <div className="nb2-nav-group">
        <div className="nb2-nav-label">Recent</div>
        {recentNotes.length === 0 ? (
          <p className="nb2-nav-empty">
            {query ? "No notes match your search." : "No saved notes yet."}
          </p>
        ) : (
          <ul className="nb2-nav-list">
            {recentNotes.map((item) => {
              const isFav = favoriteNoteIds.includes(item.id);
              return (
                <li key={item.id} className="nb2-nav-row">
                  <button
                    type="button"
                    className={`nb2-nav-item ${item.id === activeNoteId ? "active" : ""}`}
                    onClick={() => onSelectNote(item.id)}
                  >
                    <span className="nb2-nav-title">{item.title || "Untitled"}</span>
                    <span className="nb2-nav-meta">{formatShortDate(item.updated_at)}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={isFav ? `Unstar ${item.title || "note"}` : `Star ${item.title || "note"}`}
                    className={`nb2-star-btn ${isFav ? "starred" : ""}`}
                    onClick={() => onToggleFavoriteNote(item.id)}
                  >
                    <StarIcon filled={isFav} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Folders / Notebooks */}
      <div className="nb2-nav-group">
        <div className="nb2-nav-head-row">
          <span className="nb2-nav-label">Folders</span>
          <button
            type="button"
            className="nb2-text-link-btn"
            onClick={() => setNewFolderOpen((o) => !o)}
          >
            {newFolderOpen ? "Close" : "+ New"}
          </button>
        </div>

        {newFolderOpen && (
          <form className="nb2-new-folder-form" onSubmit={submitFolder}>
            <input
              aria-label="New folder name"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder={`e.g. Biology, Book ${notebooks.length + 1}`}
            />
            <div className="nb2-folder-selects">
              <select
                aria-label="Folder theme"
                value={folderTheme}
                onChange={(e) => setFolderTheme(e.target.value as NoteBloomTheme)}
              >
                {themes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="College notebook size"
                value={folderSize}
                onChange={(e) => setFolderSize(e.target.value as NotebookSizeId)}
              >
                {NOTEBOOK_SIZE_OPTIONS.map((sz) => (
                  <option key={sz.id} value={sz.id}>
                    {sz.title}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="nb2-folder-create-btn">
              Create folder
            </button>
          </form>
        )}

        <ul className="nb2-nav-list">
          {visibleFolders.map((nb) => {
            const folderNotes = matchingNotes.filter((n) => n.notebook === nb);
            const isActiveFolder = nb === activeNotebook;
            const isStarred = favoriteFolders.includes(nb);
            return (
              <li key={nb} className="nb2-folder-block">
                <div className="nb2-nav-row">
                  <button
                    type="button"
                    className={`nb2-nav-item ${isActiveFolder ? "active" : ""}`}
                    onClick={() => onSelectNotebook(nb)}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5 shrink-0">
                      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                    </svg>
                    <span className="nb2-nav-title">{nb}</span>
                    <span className="nb2-nav-meta">{folderNotes.length}</span>
                  </button>
                  {onNewPageInFolder && (
                    <button
                      type="button"
                      aria-label={`Add new page in ${nb}`}
                      title={`New page in ${nb}`}
                      className="nb2-folder-add-btn"
                      onClick={() => onNewPageInFolder(nb)}
                    >
                      +
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={isStarred ? `Unstar folder ${nb}` : `Star folder ${nb}`}
                    className={`nb2-star-btn ${isStarred ? "starred" : ""}`}
                    onClick={() => onToggleFavoriteFolder(nb)}
                  >
                    <StarIcon filled={isStarred} />
                  </button>
                  {onDeleteFolder && notebooks.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove folder ${nb}`}
                      className="nb2-folder-del-btn"
                      onClick={() => onDeleteFolder(nb)}
                    >
                      ×
                    </button>
                  )}
                </div>

                {isActiveFolder && folderNotes.length > 0 && (
                  <ul className="nb2-subnotes-list">
                    {folderNotes.map((pg) => (
                      <li key={pg.id}>
                        <button
                          type="button"
                          className={`nb2-subnote-btn ${pg.id === activeNoteId ? "active" : ""}`}
                          onClick={() => onSelectNote(pg.id)}
                        >
                          <span>{pg.title || "Untitled"}</span>
                          <small>#{pg.pageNumber}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
