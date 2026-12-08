import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { API_BASE_URL, getToken } from "../lib/auth";
import { pickNoteBloomWelcomeGreeting } from "../lib/notebloomGreetings";
import {
  DEFAULT_NOTEBOOK_NAME,
  getNextPageNumberForNotebook,
  loadNotebookCatalog,
  NOTEBOOK_SIZE_OPTIONS,
  saveNotebookCatalog,
  type NotebookCatalogState,
  type NotebookSizeId,
} from "../lib/notebloomNotebooks";
import {
  parseNoteBloomVoiceCommand,
  type NoteBloomHand,
  type NoteBloomTheme,
} from "../lib/notebloomVoiceParser";
import type { VoiceCommandAction } from "../lib/voiceCommandRouter";
import {
  getVoiceServiceForAgent,
  hasUserTapped,
  markUserTapped,
  playWritingScratchSound,
  resolveVoiceLocale,
  translateWithoutGeminiApi,
  type VoiceLangCode,
} from "../voice";
import {
  NoteBloomCollegeRibbon,
  type NoteTemplateKind,
  type PageFontSizeMode,
  type PageLayoutMode,
  type PageVersionSnapshot,
  type PaperRulingMode,
  type StudioRibbonTab,
  type TextAlignMode,
} from "./NoteBloomCollegeRibbon";
import { NoteBloomInkCanvas, type NoteBloomInkTool } from "./NoteBloomInkCanvas";
import { NoteBloomRecorder } from "./NoteBloomRecorder";
import { NoteBloomSidebar, type SidebarNoteItem } from "./NoteBloomSidebar";
import { NoteBloomStrokePen } from "./NoteBloomStrokePen";

type Theme = NoteBloomTheme;
type Hand = NoteBloomHand;
type DiagramNode = { id: string; label: string; x: number; y: number };
type DiagramEdge = { from: string; to: string; label?: string | null };
type Diagram = { kind: string; label: string; steps?: string[]; nodes?: DiagramNode[]; edges?: DiagramEdge[] };
type Note = {
  id: number;
  title: string;
  content: string;
  transcript: string;
  theme: Theme;
  handwriting: Hand;
  diagrams: Diagram[];
  updated_at: string;
};

type PendingSendState = {
  target?: string;
  method: "share" | "email";
};

type CoverPhase = "front" | "opening" | "open" | "closing-to-back" | "back" | "flipping-to-front";

interface EmbeddedNoteImage {
  id: string;
  name: string;
  dataUrl: string;
}

const PEN_INK_PRESETS = [
  { color: "#1e293b", label: "Midnight" },
  { color: "#2563eb", label: "Royal Blue" },
  { color: "#0f766e", label: "Emerald" },
  { color: "#7c3aed", label: "Violet" },
  { color: "#be185d", label: "Rose" },
  { color: "#8a5a00", label: "Amber Gold" },
  { color: "#111827", label: "Jet Black" },
];

const PEN_COLOR_KEY = "woicely_notebloom_pen_color";

function loadSavedPenColor(): string {
  if (typeof window === "undefined") return "#1e293b";
  try {
    const saved = window.localStorage.getItem(PEN_COLOR_KEY);
    if (saved && /^#[0-9a-fA-F]{6}$/.test(saved)) return saved;
  } catch {
    // Ignore storage read failures.
  }
  return "#1e293b";
}

interface SavedWorkspaceSession {
  note: Note | null;
  draftNotes: Note[];
  draftPageNumber: number;
  activeNotebook: string;
  paperRuling: PaperRulingMode;
  layoutMode: PageLayoutMode;
  fontSize: PageFontSizeMode;
  textAlign: TextAlignMode;
  penColor: string;
  showWelcome: boolean;
  dirty: boolean;
}

function sessionStorageKey(userName?: string | null): string {
  const scope = (userName || "default").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_") || "default";
  return `woicely_notebloom_session_${scope}`;
}

function readWorkspaceSession(userName?: string | null): SavedWorkspaceSession | null {
  if (typeof window === "undefined") return null;
  const key = sessionStorageKey(userName);
  const raw = window.sessionStorage?.getItem(key) || window.localStorage?.getItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedWorkspaceSession>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      note: parsed.note ?? null,
      draftNotes: Array.isArray(parsed.draftNotes) ? parsed.draftNotes : [],
      draftPageNumber: typeof parsed.draftPageNumber === "number" ? parsed.draftPageNumber : 1,
      activeNotebook: typeof parsed.activeNotebook === "string" ? parsed.activeNotebook : DEFAULT_NOTEBOOK_NAME,
      paperRuling: parsed.paperRuling ?? "college",
      layoutMode: parsed.layoutMode ?? "single",
      fontSize: parsed.fontSize ?? "md",
      textAlign: parsed.textAlign ?? "left",
      penColor: typeof parsed.penColor === "string" ? parsed.penColor : "#1e293b",
      showWelcome: typeof parsed.showWelcome === "boolean" ? parsed.showWelcome : true,
      dirty: Boolean(parsed.dirty),
    };
  } catch {
    return null;
  }
}

function writeWorkspaceSession(userName: string | null | undefined, session: SavedWorkspaceSession) {
  if (typeof window === "undefined") return;
  const key = sessionStorageKey(userName);
  const serialized = JSON.stringify(session);
  try {
    window.sessionStorage?.setItem(key, serialized);
    window.localStorage?.setItem(key, serialized);
  } catch {
    // Ignore storage quota errors.
  }
}

function subjectTagForNotebook(name: string, fallbackMark: string): { mark: string; label: string } {
  const lower = name.trim().toLowerCase();
  if (/\bbio/i.test(lower)) return { mark: "BIO", label: "Biology Notebook" };
  if (/\bchem/i.test(lower)) return { mark: "CHM", label: "Chemistry Notebook" };
  if (/\bphys/i.test(lower)) return { mark: "PHY", label: "Physics Notebook" };
  if (/\bmath|calc|alg/i.test(lower)) return { mark: "MTH", label: "Mathematics Notebook" };
  if (/\bhist/i.test(lower)) return { mark: "HIS", label: "History Notebook" };
  if (/\bcode|cs|prog|algo/i.test(lower)) return { mark: "CS", label: "Computer Science" };
  if (/\bjournal|diary/i.test(lower)) return { mark: "JRN", label: "Personal Journal" };
  return { mark: fallbackMark, label: "Voice Notebook" };
}

const themes: { id: Theme; name: string; mark: string }[] = [
  { id: "floral", name: "Floral Notebook", mark: "FL" },
  { id: "hearts", name: "Little Hearts", mark: "HT" },
  { id: "lavender", name: "Lavender Pages", mark: "LV" },
  { id: "sage", name: "Sage Notes", mark: "SG" },
  { id: "classic", name: "Classic Paper", mark: "CL" },
];

const hands: { id: Hand; name: string; family: string }[] = [
  { id: "cursive", name: "Soft Cursive", family: "Caveat, cursive" },
  { id: "clean", name: "Clean Notes", family: "Patrick Hand, cursive" },
  { id: "casual", name: "Casual Notes", family: "Kalam, cursive" },
  { id: "rounded", name: "Rounded", family: "Nunito, sans-serif" },
  { id: "script", name: "Classic Script", family: "'Playfair Display', cursive" },
];

const concepts = [
  { id: "transformer", label: "Transformer" },
  { id: "binary_search", label: "Binary Search" },
  { id: "heart", label: "Human Heart" },
  { id: "photosynthesis", label: "Photosynthesis" },
  { id: "stack_queue", label: "Stack and Queue" },
  { id: "osi_model", label: "OSI Model" },
];

const conceptTerms: Record<string, string[]> = {
  transformer: ["transformer", "primary winding", "secondary winding"],
  binary_search: ["binary search", "sorted array"],
  heart: ["heart", "cardiac", "atrium", "ventricle", "aorta", "vena cava"],
  photosynthesis: ["photosynthesis", "chlorophyll"],
  stack_queue: ["stack", "queue", "lifo", "fifo"],
  osi_model: ["osi model", "transport layer", "data link layer"],
};

function findConcepts(text: string) {
  const source = text.toLocaleLowerCase();
  return concepts.filter((concept) =>
    (conceptTerms[concept.id] ?? [concept.label.toLowerCase()]).some((term) => source.includes(term)),
  );
}

function topicDiagram(label: string, source: string, points: string[] = []): Diagram {
  const available = points.length
    ? points
    : source
      .split(/(?<=[.!?])\s+|\n+/)
      .map((line) => line.replace(/^[-•#\s]+/, "").trim())
      .filter((line) => line.length > 8);
  const words = label
    .toLocaleLowerCase()
    .split(/\W+/)
    .filter((word) => word.length > 3);
  const related = available.filter((point) => words.some((word) => point.toLocaleLowerCase().includes(word)));
  const selected = (related.length >= 2 ? related : available).slice(0, 4);
  const pointsToShow = selected.length ? selected : [`Core idea: ${label}`, "Key stages & flow", "Outcome & examples"];
  const nodes: DiagramNode[] = [{ id: "topic", label, x: 50, y: 12 }];
  pointsToShow.forEach((point, index) =>
    nodes.push({ id: `idea-${index + 1}`, label: point.slice(0, 80), x: [14, 38, 62, 86][index], y: 78 }),
  );
  const edges: DiagramEdge[] = pointsToShow.map((_, index) => ({
    from: "topic",
    to: `idea-${index + 1}`,
    label: "includes",
  }));
  return { kind: "general", label: `${label} · concept map`, nodes, edges };
}

function diagramsForNote(text: string, title: string): Diagram[] {
  const source = text.trim();
  if (!source) return [];
  const matches = findConcepts(`${title} ${source}`);
  if (matches.length) return matches.map((match) => ({ kind: match.id, label: match.label }));
  return [topicDiagram(title || "Main ideas", source)];
}

async function api(path: string, init: RequestInit = {}) {
  const token = getToken();
  const response = await fetch(`${API_BASE_URL}/agents/notebloom${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.detail || `Request failed (${response.status})`);
  }
  return response.status === 204 ? null : response.json();
}

function DiagramView({
  kind,
  label,
  steps,
  nodes,
  edges,
  onRemove,
}: {
  kind: string;
  label: string;
  steps?: string[];
  nodes?: DiagramNode[];
  edges?: DiagramEdge[];
  onRemove: () => void;
}) {
  const markerId = `nb-arrow-${useId().replace(/:/g, "")}`;
  const lines: Record<string, string[]> = {
    transformer: ["Input voltage", "Primary winding", "Magnetic core + flux", "Secondary winding", "Output voltage"],
    binary_search: ["Sorted array", "Left → Middle ← Right", "Compare middle value", "Keep matching half", "Repeat until found"],
    heart: ["Body → Vena cava", "Right atrium → Right ventricle", "Lungs: oxygenation", "Left atrium → Left ventricle", "Aorta → Body"],
    photosynthesis: ["Sunlight + chlorophyll", "CO₂ → Leaf ← Water", "Light energy captured", "Glucose produced", "O₂ released"],
    stack_queue: ["STACK · LIFO", "push → [top] → pop", "QUEUE · FIFO", "enqueue → [rear … front] → dequeue"],
    osi_model: ["7 · Application", "6 · Presentation", "5 · Session", "4 · Transport", "3 · Network", "2 · Data Link", "1 · Physical"],
  };
  const visualSteps = steps?.length ? steps : lines[kind] ?? [label, "Key components", "Process and relationships"];
  const graph = nodes && nodes.length > 1;
  const nodeCenter = (node: DiagramNode) => ({ x: 60 + node.x * 5.6, y: 30 + node.y * 3.6 });
  const wrapLabel = (value: string) => {
    const words = value.split(/\s+/);
    const rows: string[] = [];
    let row = "";
    for (const word of words) {
      if (row && `${row} ${word}`.length > 18) {
        rows.push(row);
        row = word;
      } else row = row ? `${row} ${word}` : word;
    }
    if (row) rows.push(row);
    return rows.slice(0, 3);
  };
  return (
    <figure className="nb-diagram">
      <button aria-label={`Remove ${label} diagram`} onClick={onRemove}>
        ×
      </button>
      <figcaption>{label}</figcaption>
      <svg
        viewBox={
          graph
            ? "0 0 680 420"
            : kind === "heart"
              ? "0 0 680 390"
              : `0 0 520 ${Math.max(130, visualSteps.length * 42 + 25)}`
        }
        role="img"
        aria-label={`${label} educational diagram`}
      >
        <defs>
          <marker id={markerId} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path className="nb-diagram-arrow" d="M0,0 L0,6 L7,3 z" />
          </marker>
        </defs>
        {graph ? (
          <>
            {(edges ?? []).map((edge, index) => {
              const source = nodes.find((node) => node.id === edge.from);
              const target = nodes.find((node) => node.id === edge.to);
              if (!source || !target) return null;
              const a = nodeCenter(source);
              const b = nodeCenter(target);
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const length = Math.max(1, Math.hypot(dx, dy));
              const ux = dx / length;
              const uy = dy / length;
              return (
                <g key={`${edge.from}-${edge.to}-${index}`}>
                  <line
                    className="nb-diagram-edge"
                    x1={a.x + ux * 62}
                    y1={a.y + uy * 28}
                    x2={b.x - ux * 66}
                    y2={b.y - uy * 30}
                    markerEnd={`url(#${markerId})`}
                  />
                  {edge.label && (
                    <text className="nb-diagram-edge-label" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 5} textAnchor="middle">
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}
            {nodes.map((node) => {
              const center = nodeCenter(node);
              const rows = wrapLabel(node.label);
              return (
                <g key={node.id}>
                  <rect className="nb-diagram-node" x={center.x - 62} y={center.y - 27} width="124" height="54" rx="12" />
                  <text className="nb-diagram-node-label" x={center.x} y={center.y - (rows.length - 1) * 7} textAnchor="middle">
                    {rows.map((row, index) => (
                      <tspan key={index} x={center.x} dy={index === 0 ? 0 : 15}>
                        {row}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </>
        ) : kind === "heart" ? (
          <g className="nb-heart-diagram">
            <text className="nb-heart-caption" x="340" y="22" textAnchor="middle">
              Blood flow through the four chambers
            </text>
            <path className="nb-heart-vessel oxygen-poor" d="M219 35v92m0 105v81" />
            <path className="nb-heart-vessel oxygen-rich" d="M444 184h78m-78 32h78" />
            <path className="nb-heart-vessel oxygen-rich" d="M353 132V73c0-22 18-38 40-38s40 16 40 38v108" />
            <path
              className="nb-heart-outline"
              d="M330 342c-23-17-173-118-173-205 0-49 36-78 79-78 39 0 67 23 94 58 27-35 55-58 94-58 43 0 79 29 79 78 0 87-150 188-173 205Z"
            />
            <path className="nb-heart-septum" d="M330 125v191" />
            <rect className="nb-heart-chamber oxygen-poor" x="208" y="145" width="104" height="66" rx="26" />
            <rect className="nb-heart-chamber oxygen-poor" x="208" y="230" width="104" height="77" rx="28" />
            <rect className="nb-heart-chamber oxygen-rich" x="348" y="145" width="104" height="66" rx="26" />
            <rect className="nb-heart-chamber oxygen-rich" x="348" y="230" width="104" height="77" rx="28" />
            <text className="nb-heart-label" x="260" y="174" textAnchor="middle">
              <tspan x="260">Right</tspan>
              <tspan x="260" dy="16">atrium</tspan>
            </text>
            <text className="nb-heart-label" x="260" y="262" textAnchor="middle">
              <tspan x="260">Right</tspan>
              <tspan x="260" dy="16">ventricle</tspan>
            </text>
            <text className="nb-heart-label" x="400" y="174" textAnchor="middle">
              <tspan x="400">Left</tspan>
              <tspan x="400" dy="16">atrium</tspan>
            </text>
            <text className="nb-heart-label" x="400" y="262" textAnchor="middle">
              <tspan x="400">Left</tspan>
              <tspan x="400" dy="16">ventricle</tspan>
            </text>
            <path className="nb-heart-flow oxygen-poor-flow" d="M260 211v18m52 18h29m-29 18h29" markerEnd={`url(#${markerId})`} />
            <path className="nb-heart-flow oxygen-rich-flow" d="M400 211v18m-52 18h-29m29 18h-29" markerEnd={`url(#${markerId})`} />
            <text className="nb-heart-vessel-label" x="170" y="111" textAnchor="end">
              Vena cava
            </text>
            <text className="nb-heart-vessel-label" x="528" y="174">
              To lungs
            </text>
            <text className="nb-heart-vessel-label" x="480" y="56">
              Aorta → body
            </text>
            <text className="nb-heart-legend oxygen-poor-text" x="175" y="370" textAnchor="middle">
              Oxygen-poor blood
            </text>
            <text className="nb-heart-legend oxygen-rich-text" x="500" y="370" textAnchor="middle">
              Oxygen-rich blood
            </text>
          </g>
        ) : (
          visualSteps.map((line, index) => (
            <g key={`${line}-${index}`} transform={`translate(25 ${14 + index * 42})`}>
              <rect x="0" y="0" width="460" height="32" rx="12" />
              <text x="230" y="21" textAnchor="middle">
                {line}
              </text>
              {index < visualSteps.length - 1 && <path d="M230 32v8" markerEnd={`url(#${markerId})`} />}
            </g>
          ))
        )}
      </svg>
    </figure>
  );
}

function NoteText({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*.+?\*\*|==.+?==|__.+?__|~~.+?~~|\*[^*\n]+\*)/g)
        .map((part, index) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            return (
              <strong className="nb-keyword" key={index}>
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith("==") && part.endsWith("==")) {
            return (
              <mark className="nb-highlight" key={index}>
                {part.slice(2, -2)}
              </mark>
            );
          }
          if (part.startsWith("__") && part.endsWith("__")) {
            return (
              <span className="nb-underline" key={index}>
                {part.slice(2, -2)}
              </span>
            );
          }
          if (part.startsWith("~~") && part.endsWith("~~")) {
            return (
              <span className="nb-strike" key={index}>
                {part.slice(2, -2)}
              </span>
            );
          }
          if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
            return <em key={index}>{part.slice(1, -1)}</em>;
          }
          return part;
        })}
    </>
  );
}

function FormattedNote({
  content,
  fontFamily,
  inkColor,
  onToggleChecklistLine,
}: {
  content: string;
  fontFamily: string;
  inkColor: string;
  onToggleChecklistLine?: (lineIndex: number) => void;
}) {
  return (
    <div className="nb-formatted-note" style={{ fontFamily, color: inkColor }}>
      {content.split("\n").map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={index} className="nb-note-spacer" />;
        if (trimmed === "---" || trimmed === "***") {
          return <hr key={index} className="nb-note-divider" />;
        }
        if (/^- \[( |x|X)\] /.test(trimmed)) {
          const checked = /^- \[(x|X)\] /.test(trimmed);
          const body = trimmed.replace(/^- \[(?: |x|X)\] /, "");
          return (
            <label key={index} className={`nb-note-check-row ${checked ? "done" : ""}`}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggleChecklistLine?.(index)}
              />
              <span>
                <NoteText text={body} />
              </span>
            </label>
          );
        }
        if (trimmed.startsWith("> ")) {
          return (
            <blockquote key={index} className="nb-note-quote">
              <NoteText text={trimmed.slice(2)} />
            </blockquote>
          );
        }
        if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
          const cells = trimmed
            .slice(1, -1)
            .split("|")
            .map((c) => c.trim());
          if (cells.every((c) => /^[-:]+$/.test(c))) return null;
          return (
            <div
              key={index}
              className="nb-note-table-row"
              style={{ gridTemplateColumns: `repeat(${Math.max(cells.length, 1)}, minmax(0, 1fr))` }}
            >
              {cells.map((cell, ci) => (
                <span key={ci} className="nb-note-table-cell">
                  <NoteText text={cell} />
                </span>
              ))}
            </div>
          );
        }
        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={index} className="nb-note-subtitle" style={{ color: inkColor }}>
              <NoteText text={trimmed.slice(4)} />
            </h4>
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <h3 key={index} className="nb-note-heading" style={{ color: inkColor }}>
              <NoteText text={trimmed.slice(3)} />
            </h3>
          );
        }
        if (trimmed.startsWith("# ")) {
          return (
            <h2 key={index} className="nb-note-heading" style={{ color: inkColor }}>
              <NoteText text={trimmed.slice(2)} />
            </h2>
          );
        }
        if (trimmed.startsWith("**") && trimmed.endsWith("**")) {
          return (
            <h4 key={index} className="nb-note-subtitle" style={{ color: inkColor }}>
              {trimmed.slice(2, -2)}
            </h4>
          );
        }
        if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
          return (
            <div key={index} className="nb-note-bullet">
              <span aria-hidden="true">-</span>
              <p>
                <NoteText text={trimmed.slice(2)} />
              </p>
            </div>
          );
        }
        return (
          <p key={index} className="nb-note-paragraph">
            <NoteText text={trimmed} />
          </p>
        );
      })}
    </div>
  );
}

interface NoteBloomWorkspaceProps {
  userName?: string | null;
  onVoiceCommand?: (action: VoiceCommandAction) => void;
}

export function NoteBloomWorkspace({ userName, onVoiceCommand }: NoteBloomWorkspaceProps) {
  const firstName = userName?.trim().split(/\s+/)[0] || "there";
  const [introGreeting] = useState<string>(() => pickNoteBloomWelcomeGreeting(firstName).text);
  const [initialSession] = useState<SavedWorkspaceSession | null>(() => readWorkspaceSession(userName));

  const [notes, setNotes] = useState<Note[]>([]);
  const [draftNotes, setDraftNotes] = useState<Note[]>(() => initialSession?.draftNotes ?? []);
  const [note, setNote] = useState<Note | null>(() => initialSession?.note ?? null);
  const [catalog, setCatalog] = useState<NotebookCatalogState>(() => {
    const base = loadNotebookCatalog(userName);
    if (initialSession?.activeNotebook && base.notebooks.includes(initialSession.activeNotebook)) {
      return { ...base, activeNotebook: initialSession.activeNotebook };
    }
    return base;
  });
  const [draftPageNumber, setDraftPageNumber] = useState(() => initialSession?.draftPageNumber ?? 1);
  const [customDiagramTopic, setCustomDiagramTopic] = useState("");

  // Dashboard sidebar, search, voice state, welcome notebook, and commands info
  const [nbSidebarOpen, setNbSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [commandsInfoOpen, setCommandsInfoOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(() => {
    const restoredHasText = Boolean(
      initialSession?.note?.title?.trim() || initialSession?.note?.content?.trim(),
    );
    return restoredHasText ? false : (initialSession?.showWelcome ?? true);
  });
  const [welcomeRevealed, setWelcomeRevealed] = useState(0);
  const [voiceActive, setVoiceActive] = useState(false);

  const [coverPhase, setCoverPhase] = useState<CoverPhase>("open");
  const [activePenZone, setActivePenZone] = useState<"heading" | "body">("heading");

  // College studio tools (Tabbed ribbon, lined paper default, physical notebook sizes, align, find, translate, snapshots)
  const [paperRuling, setPaperRuling] = useState<PaperRulingMode>(
    () => initialSession?.paperRuling ?? "college",
  );
  const [layoutMode, setLayoutMode] = useState<PageLayoutMode>(
    () => initialSession?.layoutMode ?? "single",
  );
  const [fontSize, setFontSize] = useState<PageFontSizeMode>(() => initialSession?.fontSize ?? "md");
  const [textAlign, setTextAlign] = useState<TextAlignMode>(() => initialSession?.textAlign ?? "left");
  const [drawTool, setDrawTool] = useState<NoteBloomInkTool>("text");
  const [strokeWidth, setStrokeWidth] = useState<number>(3.5);
  const [inkUndoSignal, setInkUndoSignal] = useState(0);
  const [inkClearSignal, setInkClearSignal] = useState(0);
  const [hasInkStrokes, setHasInkStrokes] = useState(false);
  const [embeddedImages, setEmbeddedImages] = useState<EmbeddedNoteImage[]>([]);
  const [findQuery, setFindQuery] = useState("");
  const [translateBusy, setTranslateBusy] = useState(false);
  const [translatedPreview, setTranslatedPreview] = useState("");
  const [snapshots, setSnapshots] = useState<PageVersionSnapshot[]>([]);

  // Pen ink + stroke-by-stroke letter pen animation
  const [penColor, setPenColor] = useState<string>(
    () => initialSession?.penColor ?? loadSavedPenColor(),
  );
  const [demoWriteText, setDemoWriteText] = useState("");
  const [recentTypedText, setRecentTypedText] = useState("");
  const [revealedCount, setRevealedCount] = useState(0);
  const [lastTypedChar, setLastTypedChar] = useState("");
  const [typingPulse, setTypingPulse] = useState(false);

  // Warm tabbed ribbon state inside Tools drawer
  const [openMenu, setOpenMenu] = useState<StudioRibbonTab>("format");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [transcript, setTranscript] = useState("");
  const [organizerEngine, setOrganizerEngine] = useState<"gemini" | "local" | null>(null);
  const [editingContent, setEditingContent] = useState(true);
  const [pendingSend, setPendingSend] = useState<PendingSendState | null>(null);

  // Live voice always-on state driving the ONE NoteBloom Orb
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [interimVoice, setInterimVoice] = useState("");
  const [isInterpretingVoice, setIsInterpretingVoice] = useState(false);

  const service = getVoiceServiceForAgent("notebloom");
  const editor = useRef<HTMLTextAreaElement>(null);
  const mountedRef = useRef(true);
  const alwaysOnRef = useRef(true);
  const activeMicRef = useRef(true);
  const speakingRef = useRef(false);
  const mutedRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const voiceIntentRequestRef = useRef(0);
  const consecutiveVoiceErrorsRef = useRef(0);
  const stopMeterRef = useRef<(() => void) | null>(null);
  const startListeningRef = useRef<() => void>(() => { });
  const handleSpokenInputRef = useRef<(text: string) => void>(() => { });
  const flipTimerRef = useRef<number | null>(null);
  const greetSafetyTimerRef = useRef<number | null>(null);
  const typingPulseTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef<boolean>(Boolean(initialSession?.dirty));
  const showWelcomeRef = useRef(showWelcome);
  showWelcomeRef.current = showWelcome;

  const noteRef = useRef<Note | null>(note);
  noteRef.current = note;
  const lastSpokenPhraseRef = useRef("");
  const notesRef = useRef<Note[]>(notes);
  notesRef.current = notes;
  const draftNotesRef = useRef<Note[]>(draftNotes);
  draftNotesRef.current = draftNotes;
  const catalogRef = useRef<NotebookCatalogState>(catalog);
  catalogRef.current = catalog;
  const transcriptRef = useRef<string>(transcript);
  transcriptRef.current = transcript;
  const draftPageNumberRef = useRef<number>(draftPageNumber);
  draftPageNumberRef.current = draftPageNumber;
  const pendingSendRef = useRef<PendingSendState | null>(pendingSend);
  pendingSendRef.current = pendingSend;
  const coverPhaseRef = useRef<CoverPhase>(coverPhase);
  coverPhaseRef.current = coverPhase;

  useEffect(() => {
    saveNotebookCatalog(catalog, userName);
  }, [catalog, userName]);

  function updatePenColor(nextColor: string) {
    setPenColor(nextColor);
    try {
      window.localStorage.setItem(PEN_COLOR_KEY, nextColor);
    } catch {
      // Ignore storage failures.
    }
  }

  const loadNotes = useCallback(async () => {
    const data = (await api("/notes")) as Note[];
    setNotes(data);
    return data;
  }, []);

  const allNotes = useMemo(() => [...draftNotes, ...notes], [draftNotes, notes]);

  // Group stored and draft notes by notebook with tracked sequential page numbers
  const notebookGroups = useMemo(() => {
    const map = new Map<string, { note: Note; pageNumber: number }[]>();
    for (const nbName of catalog.notebooks) {
      map.set(nbName, []);
    }
    for (const item of allNotes) {
      const meta = catalog.noteMeta[String(item.id)];
      const nbName = meta?.notebook || DEFAULT_NOTEBOOK_NAME;
      if (!map.has(nbName)) map.set(nbName, []);
      map.get(nbName)!.push({
        note: item,
        pageNumber: meta?.pageNumber || map.get(nbName)!.length + 1,
      });
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.pageNumber - b.pageNumber || Math.abs(a.note.id) - Math.abs(b.note.id));
    }
    return map;
  }, [allNotes, catalog]);

  const activeNotebook = useMemo(() => {
    if (note && note.id !== 0 && catalog.noteMeta[String(note.id)]?.notebook) {
      return catalog.noteMeta[String(note.id)].notebook;
    }
    return catalog.activeNotebook || DEFAULT_NOTEBOOK_NAME;
  }, [catalog, note]);

  const activeNotebookPages = useMemo(
    () => notebookGroups.get(activeNotebook) ?? [],
    [activeNotebook, notebookGroups],
  );

  // Selected theme governs BOTH the Book Cover and the Note Page
  const activeTheme: Theme = useMemo(() => {
    if (note?.theme) return note.theme;
    const savedNbTheme = catalog.notebookThemes?.[activeNotebook];
    if (savedNbTheme) return savedNbTheme;
    if (activeNotebookPages[0]?.note.theme) return activeNotebookPages[0].note.theme;
    return "classic";
  }, [activeNotebook, activeNotebookPages, catalog.notebookThemes, note?.theme]);

  const selectedTheme = useMemo(() => themes.find((item) => item.id === activeTheme) ?? themes[0], [activeTheme]);
  const coverSubject = useMemo(
    () => subjectTagForNotebook(activeNotebook, selectedTheme.mark),
    [activeNotebook, selectedTheme.mark],
  );

  const activeHandFamily = useMemo(
    () => hands.find((h) => h.id === (note?.handwriting ?? "cursive"))?.family ?? "Caveat, cursive",
    [note?.handwriting],
  );

  const currentPageNumber = useMemo(() => {
    if (!note) return 1;
    if (note.id !== 0 && catalog.noteMeta[String(note.id)]?.pageNumber) {
      return catalog.noteMeta[String(note.id)].pageNumber;
    }
    return draftPageNumber;
  }, [catalog.noteMeta, draftPageNumber, note]);

  const change = useCallback(<K extends keyof Note>(key: K, value: Note[K]) => {
    dirtyRef.current = true;
    setNote((n) => {
      if (!n) return n;
      const updated = { ...n, [key]: value, updated_at: new Date().toISOString() };
      if (updated.id < 0) {
        setDraftNotes((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      }
      return updated;
    });
  }, []);

  const triggerTypingStroke = useCallback((nextText: string) => {
    const ch = nextText.slice(-1);
    if (ch) setLastTypedChar(ch);
    setTypingPulse(true);
    if (typingPulseTimerRef.current !== null) {
      window.clearTimeout(typingPulseTimerRef.current);
    }
    typingPulseTimerRef.current = window.setTimeout(() => {
      setTypingPulse(false);
      typingPulseTimerRef.current = null;
    }, 360);
  }, []);

  const openNoteRecord = useCallback((item: Note) => {
    const diagrams = item.diagrams.length ? item.diagrams : diagramsForNote(item.content || item.transcript, item.title);
    const meta = catalogRef.current.noteMeta[String(item.id)];
    const nbName = meta?.notebook || DEFAULT_NOTEBOOK_NAME;
    const folderTheme = catalogRef.current.notebookThemes?.[nbName];
    const resolvedTheme = folderTheme ?? item.theme ?? "classic";
    setCatalog((prev) => ({
      ...prev,
      activeNotebook: prev.notebooks.includes(nbName) ? nbName : prev.activeNotebook,
      notebookThemes: {
        ...prev.notebookThemes,
        [nbName]: prev.notebookThemes?.[nbName] ?? resolvedTheme,
      },
    }));
    setDraftPageNumber(meta?.pageNumber || 1);
    setNote({ ...item, theme: resolvedTheme, handwriting: item.handwriting || "cursive", diagrams });
    setTranscript(item.transcript);
    setEditingContent(true);
    setPendingSend(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadNotes()
      .then((data) => {
        if (mountedRef.current && data.length > 0 && !noteRef.current) {
          openNoteRecord(data[0]);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load notes"));
  }, [loadNotes, openNoteRecord]);

  // Preserve in-progress writing exactly where left off when switching agents
  useEffect(() => {
    writeWorkspaceSession(userName, {
      note,
      draftNotes,
      draftPageNumber,
      activeNotebook: catalog.activeNotebook || DEFAULT_NOTEBOOK_NAME,
      paperRuling,
      layoutMode,
      fontSize,
      textAlign,
      penColor,
      showWelcome,
      dirty: dirtyRef.current,
    });
  }, [
    catalog.activeNotebook,
    draftNotes,
    draftPageNumber,
    fontSize,
    layoutMode,
    note,
    paperRuling,
    penColor,
    showWelcome,
    textAlign,
    userName,
  ]);

  // Auto-save unfinished notes ONLY when closing/unloading the application
  useEffect(() => {
    const flushSaveOnAppClose = () => {
      const token = getToken();
      if (!token) return;
      const toFlush: Note[] = [];
      const current = noteRef.current;
      if (current && dirtyRef.current && (current.title.trim() || current.content.trim())) {
        toFlush.push(current);
      }
      for (const draft of draftNotesRef.current) {
        if (
          draft.id < 0 &&
          draft.id !== current?.id &&
          (draft.title.trim() || draft.content.trim())
        ) {
          toFlush.push(draft);
        }
      }
      for (const item of toFlush) {
        const isPersisted = item.id > 0;
        const pageNum =
          item.id !== 0
            ? catalogRef.current.noteMeta[String(item.id)]?.pageNumber || draftPageNumberRef.current
            : draftPageNumberRef.current;
        try {
          void fetch(
            `${API_BASE_URL}/agents/notebloom${isPersisted ? `/notes/${item.id}` : "/notes"}`,
            {
              method: isPersisted ? "PUT" : "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                title: item.title.trim() || `Page ${pageNum}`,
                content: item.content,
                transcript: item.transcript || transcriptRef.current,
                theme: item.theme,
                handwriting: item.handwriting || "cursive",
                diagrams: item.diagrams,
              }),
              keepalive: true,
            },
          );
        } catch {
          // Local session snapshot remains backed up for recovery.
        }
      }
      dirtyRef.current = false;
    };

    window.addEventListener("pagehide", flushSaveOnAppClose);
    window.addEventListener("beforeunload", flushSaveOnAppClose);
    return () => {
      window.removeEventListener("pagehide", flushSaveOnAppClose);
      window.removeEventListener("beforeunload", flushSaveOnAppClose);
    };
  }, []);

  const createBlankPage = useCallback(
    (targetNotebook = activeNotebook, pageTheme?: Theme) => {
      const existingIds = [...draftNotesRef.current, ...notesRef.current].map((item) => item.id);
      const nextPageNum = getNextPageNumberForNotebook(
        catalogRef.current,
        targetNotebook,
        existingIds,
      );
      const resolvedTheme =
        pageTheme ??
        catalogRef.current.notebookThemes?.[targetNotebook] ??
        noteRef.current?.theme ??
        "classic";
      const draftId = -(Date.now() + Math.floor(Math.random() * 999));
      const newDraft: Note = {
        id: draftId,
        title: "",
        content: "",
        transcript: "",
        theme: resolvedTheme,
        handwriting: noteRef.current?.handwriting ?? "cursive",
        diagrams: [],
        updated_at: new Date().toISOString(),
      };
      setDraftNotes((prev) => [...prev, newDraft]);
      setCatalog((prev) => ({
        ...prev,
        notebooks: prev.notebooks.includes(targetNotebook) ? prev.notebooks : [...prev.notebooks, targetNotebook],
        activeNotebook: targetNotebook,
        notebookThemes: { ...prev.notebookThemes, [targetNotebook]: resolvedTheme },
        noteMeta: {
          ...prev.noteMeta,
          [String(draftId)]: { notebook: targetNotebook, pageNumber: nextPageNum },
        },
      }));
      setDraftPageNumber(nextPageNum);
      setActivePenZone("heading");
      setNote(newDraft);
      setTranscript("");
      setEditingContent(true);
      setPendingSend(null);
      setShowWelcome(false);
      return nextPageNum;
    },
    [activeNotebook],
  );

  // Ensure a draft/page object exists behind the cover so the smooth fold reveal shows real paper immediately
  const ensureActivePageLoaded = useCallback(() => {
    if (noteRef.current) return noteRef.current;
    const existing = activeNotebookPages[0]?.note;
    if (existing) {
      openNoteRecord(existing);
      return existing;
    }
    createBlankPage(catalogRef.current.activeNotebook);
    return null;
  }, [activeNotebookPages, createBlankPage, openNoteRecord]);

  const openBookWithAnimation = useCallback(() => {
    ensureActivePageLoaded();
    setOpenMenu("none");
    setActivePenZone("heading");
    setCoverPhase("open");
  }, [ensureActivePageLoaded]);

  const renameActiveNotebook = useCallback(
    (rawNewName: string) => {
      const nextName = rawNewName.trim();
      if (!nextName) return activeNotebook;
      const oldName = activeNotebook;
      if (nextName === oldName) return oldName;

      setCatalog((prev) => {
        const updatedList = Array.from(
          new Set(prev.notebooks.map((nb) => (nb === oldName ? nextName : nb))),
        );
        const updatedMeta: typeof prev.noteMeta = {};
        for (const [id, meta] of Object.entries(prev.noteMeta)) {
          updatedMeta[id] =
            meta.notebook === oldName ? { ...meta, notebook: nextName } : meta;
        }
        const updatedThemes = { ...prev.notebookThemes };
        if (updatedThemes[oldName]) {
          updatedThemes[nextName] = updatedThemes[oldName];
          delete updatedThemes[oldName];
        }
        const updatedFavorites = (prev.favoriteFolders ?? []).map((f) => (f === oldName ? nextName : f));
        return {
          ...prev,
          notebooks: updatedList,
          activeNotebook: nextName,
          noteMeta: updatedMeta,
          notebookThemes: updatedThemes,
          favoriteFolders: updatedFavorites,
        };
      });
      setStatusNote(`Renamed folder to "${nextName}".`);
      return nextName;
    },
    [activeNotebook],
  );

  const handleCreateNotebook = useCallback(
    (rawName: string, autoOpen = false) => {
      const clean = rawName.trim();
      let targetName = clean;
      if (!targetName) {
        let index = 1;
        while (catalogRef.current.notebooks.some((nb) => nb.toLowerCase() === `book ${index}`)) {
          index += 1;
        }
        targetName = `Book ${index}`;
      }
      const existingMatch = catalogRef.current.notebooks.find(
        (nb) => nb.toLowerCase() === targetName.toLowerCase(),
      );
      const finalName = existingMatch || targetName;
      const defaultThemeForSubject: Theme =
        catalogRef.current.notebookThemes?.[finalName] ?? "classic";
      setCatalog((prev) => ({
        ...prev,
        notebooks: prev.notebooks.includes(finalName) ? prev.notebooks : [...prev.notebooks, finalName],
        activeNotebook: finalName,
        notebookThemes: { ...prev.notebookThemes, [finalName]: defaultThemeForSubject },
      }));
      createBlankPage(finalName, defaultThemeForSubject);
      setOpenMenu("none");
      setCoverPhase("open");
      if (autoOpen) {
        setToolsOpen(false);
      }
      setStatusNote(`Folder "${finalName}" ready.`);
      return finalName;
    },
    [createBlankPage],
  );

  const selectNotebook = useCallback(
    (rawName: string, openImmediately = false) => {
      const match = catalogRef.current.notebooks.find((nb) =>
        nb.toLowerCase().includes(rawName.trim().toLowerCase()),
      );
      if (!match) return null;
      setCatalog((prev) => ({ ...prev, activeNotebook: match }));
      const pages = notebookGroups.get(match) ?? [];
      if (pages.length > 0) {
        openNoteRecord(pages[0].note);
      } else {
        createBlankPage(match);
      }
      setOpenMenu("none");
      setCoverPhase(openImmediately ? "open" : "front");
      return match;
    },
    [createBlankPage, notebookGroups, openNoteRecord],
  );

  const save = useCallback(
    async (overrideNote?: Note) => {
      const target = overrideNote ?? noteRef.current;
      if (!target) return null;
      const isPersisted = target.id > 0;
      const targetNotebook =
        target.id !== 0
          ? catalogRef.current.noteMeta[String(target.id)]?.notebook || catalogRef.current.activeNotebook
          : catalogRef.current.activeNotebook;
      const targetPage =
        target.id !== 0
          ? catalogRef.current.noteMeta[String(target.id)]?.pageNumber || draftPageNumberRef.current
          : draftPageNumberRef.current;

      setBusy(true);
      setError("");
      try {
        const saved = (await api(isPersisted ? `/notes/${target.id}` : "/notes", {
          method: isPersisted ? "PUT" : "POST",
          body: JSON.stringify({
            title: target.title.trim() || `Page ${targetPage}`,
            content: target.content,
            transcript: transcriptRef.current || target.transcript,
            theme: target.theme,
            handwriting: target.handwriting || "cursive",
            diagrams: target.diagrams,
          }),
        })) as Note;
        if (!isPersisted && target.id < 0) {
          setDraftNotes((prev) => prev.filter((d) => d.id !== target.id));
        }
        setCatalog((prev) => {
          const nextMeta = { ...prev.noteMeta };
          if (!isPersisted && target.id < 0) {
            delete nextMeta[String(target.id)];
          }
          nextMeta[String(saved.id)] = { notebook: targetNotebook, pageNumber: targetPage };
          return {
            ...prev,
            notebooks: prev.notebooks.includes(targetNotebook) ? prev.notebooks : [...prev.notebooks, targetNotebook],
            activeNotebook: targetNotebook,
            notebookThemes: { ...prev.notebookThemes, [targetNotebook]: saved.theme as Theme },
            noteMeta: nextMeta,
          };
        });
        dirtyRef.current = false;
        setDraftPageNumber(targetPage);
        setNote(saved);
        setTranscript(saved.transcript);
        await loadNotes();
        setOpenMenu("none");
        setStatusNote(`Saved "${saved.title}" (#${targetPage})`);
        return saved;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save note");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [loadNotes],
  );

  const generateDiagramForTopic = useCallback(
    async (topic: string) => {
      const pageContext = [
        noteRef.current?.title || "",
        noteRef.current?.content || "",
        noteRef.current?.transcript || "",
        transcriptRef.current || "",
      ].filter(Boolean).join("\n");
      const usePageKeywords = /^(?:(?:the\s+)?(?:key\s+)?(?:ideas|points|topics|keywords?)\s+(?:in|from|of)\s+(?:(?:my|the)\s+)?(?:notes?|page)|(?:(?:whatever|all|main|key)\s+)?(?:keywords?|topics?|key\s+ideas?)\s+(?:are\s+there|(?:in|from|on)\s+(?:(?:my|the)\s+)?(?:notes?|page))|(?:my|the)\s+notes?|this\s+page|that|this|it)$/i.test(topic.trim());
      const cleanTopic = usePageKeywords
        ? "key ideas in my notes"
        : topic.trim() || noteRef.current?.title || "Main ideas";
      const lower = cleanTopic.toLowerCase();

      ensureActivePageLoaded();
      if (coverPhaseRef.current === "front" || coverPhaseRef.current === "back") {
        setCoverPhase("open");
      }

      if (usePageKeywords) {
        const keywordConcepts = findConcepts(pageContext);
        if (keywordConcepts.length) {
          setNote((current) => {
            if (!current) return current;
            const existing = new Set(current.diagrams.map((diagram) => diagram.kind));
            const additions = keywordConcepts
              .filter((concept) => !existing.has(concept.id))
              .map((concept) => ({ kind: concept.id, label: concept.label }));
            return additions.length ? { ...current, diagrams: [...current.diagrams, ...additions] } : current;
          });
          setCustomDiagramTopic("");
          setOpenMenu("none");
          const labels = keywordConcepts.map((concept) => concept.label);
          setStatusNote(`Added diagrams for the note keywords: ${labels.join(", ")}.`);
          return labels.join(", ");
        }
      }

      const preset = concepts.find(
        (concept) =>
          concept.id === lower ||
          concept.label.toLowerCase() === lower ||
          (conceptTerms[concept.id] ?? []).some((term) => lower.includes(term)),
      );

      if (preset) {
        setNote((current) => {
          if (!current) return current;
          if (current.diagrams.some((d) => d.kind === preset.id)) return current;
          return { ...current, diagrams: [...current.diagrams, { kind: preset.id, label: preset.label }] };
        });
        setCustomDiagramTopic("");
        setOpenMenu("none");
        setStatusNote(`Added ${preset.label} diagram.`);
        return preset.label;
      }

      setBusy(true);
      setError("");
      try {
        const contextText = [
          `Topic: ${cleanTopic}`,
          pageContext,
        ]
          .filter(Boolean)
          .join("\n");
        const result = await api("/organise", {
          method: "POST",
          body: JSON.stringify({
            text: `Create a detailed educational flow diagram for ${cleanTopic}.\n${contextText}`,
            mode: "organise",
          }),
        });
        const generated: Diagram[] = Array.isArray(result.diagrams) ? result.diagrams : [];
        const matchingDiagram = generated.find((item) => item.label.toLowerCase().includes(lower)) || generated[0];
        const chosen: Diagram[] = usePageKeywords ? generated : matchingDiagram ? [matchingDiagram] : [];
        const diagramsToAdd = chosen.length
          ? chosen
          : [topicDiagram(cleanTopic, contextText, Array.isArray(result.key_points) ? result.key_points : [])];
        setNote((current) => {
          if (!current) return current;
          const existing = new Set(current.diagrams.map((diagram) => diagram.kind || diagram.label));
          const additions = diagramsToAdd
            .map((diagram) => ({ ...diagram, label: diagram.label || cleanTopic }))
            .filter((diagram) => !existing.has(diagram.kind || diagram.label));
          return additions.length ? { ...current, diagrams: [...current.diagrams, ...additions] } : current;
        });
        setCustomDiagramTopic("");
        setOpenMenu("none");
        const resultLabel = diagramsToAdd.map((diagram) => diagram.label).join(", ") || cleanTopic;
        setStatusNote(usePageKeywords ? `Generated diagrams from the keywords in your notes: ${resultLabel}.` : `Generated diagram for "${cleanTopic}".`);
        return resultLabel;
      } catch {
        const fallback = topicDiagram(
          cleanTopic,
          `${noteRef.current?.content || ""}\n${transcriptRef.current || ""}`,
        );
        setNote((current) => (current ? { ...current, diagrams: [...current.diagrams, fallback] } : current));
        setCustomDiagramTopic("");
        setOpenMenu("none");
        setStatusNote(`Created concept diagram for "${cleanTopic}".`);
        return cleanTopic;
      } finally {
        setBusy(false);
      }
    },
    [ensureActivePageLoaded],
  );

  const organise = useCallback(
    async (mode: "organise" | "summary" | "key_points" = "organise") => {
      const activeText = transcriptRef.current.trim() || noteRef.current?.content.trim() || "";
      if (!activeText) {
        setError("Speak or type some notes before organising.");
        return false;
      }
      if (coverPhaseRef.current === "front" || coverPhaseRef.current === "back") {
        setCoverPhase("open");
      }
      setBusy(true);
      setError("");
      try {
        const sourceText =
          mode === "summary" && noteRef.current?.content.trim()
            ? noteRef.current.content
            : transcriptRef.current || noteRef.current?.content || "";
        const result = await api("/organise", {
          method: "POST",
          body: JSON.stringify({ text: sourceText, mode }),
        });
        setOrganizerEngine(result.engine === "gemini" ? "gemini" : "local");
        const keyPoints = Array.isArray(result.key_points)
          ? result.key_points.filter((point: unknown): point is string => typeof point === "string" && point.trim().length > 0)
          : [];
        const modelConcepts =
          mode === "organise" && Array.isArray(result.concepts)
            ? result.concepts.filter(
              (concept: { name?: unknown; kind?: unknown }) =>
                typeof concept.name === "string" && typeof concept.kind === "string",
            )
            : [];
        const inferredConcepts =
          mode === "organise" ? findConcepts(sourceText).map(({ id, label }) => ({ name: label, kind: id })) : [];
        const allConcepts = [
          ...modelConcepts,
          ...inferredConcepts.filter((concept) => !modelConcepts.some((model: { kind: string }) => model.kind === concept.kind)),
        ];
        const rawDiagrams: Diagram[] =
          mode === "organise" && Array.isArray(result.diagrams)
            ? result.diagrams.filter(
              (diagram: Diagram) => Array.isArray(diagram.nodes) && diagram.nodes.length > 1 && Array.isArray(diagram.edges),
            )
            : [];
        const conceptDiagrams = allConcepts
          .filter(
            (concept: { name: string; kind: string }) =>
              !rawDiagrams.some(
                (diagram) =>
                  diagram.kind === concept.kind ||
                  diagram.label.toLocaleLowerCase().includes(concept.name.toLocaleLowerCase()),
              ),
          )
          .map((concept: { name: string; kind: string }) => {
            const preset = concepts.find((known) => known.id === concept.kind);
            return preset ? { kind: preset.id, label: preset.label } : topicDiagram(concept.name, sourceText, keyPoints);
          });
        if (mode === "organise" && !rawDiagrams.length && !conceptDiagrams.length) {
          conceptDiagrams.push(topicDiagram(result.title || "Main ideas", result.content || sourceText, keyPoints));
        }
        const diagramsToAdd = [...rawDiagrams, ...conceptDiagrams].filter(
          (diagram, index, all) =>
            all.findIndex((item) => item.kind === diagram.kind && item.label === diagram.label) === index,
        );
        setNote((current) => {
          const base = current ?? {
            id: 0,
            title: result.title || `Heading ${draftPageNumberRef.current}`,
            content: "",
            transcript: "",
            theme: activeTheme,
            handwriting: "cursive" as Hand,
            diagrams: [],
            updated_at: new Date().toISOString(),
          };
          const content = mode === "organise" ? result.content : `${base.content.trim()}\n\n${result.content}`;
          const diagrams = [...base.diagrams];
          for (const diagram of diagramsToAdd) {
            if (!diagrams.some((item) => item.kind === diagram.kind && item.label === diagram.label)) {
              diagrams.push(diagram);
            }
          }
          return {
            ...base,
            title: mode === "organise" ? result.title || base.title : base.title,
            content,
            transcript: transcriptRef.current || base.transcript,
            diagrams,
          };
        });
        if (mode === "organise") setEditingContent(false);
        setSuggested(allConcepts);
        setOpenMenu("none");
        setStatusNote(mode === "summary" ? "Added summary." : mode === "key_points" ? "Extracted key points." : "Organised notebook page.");
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "AI organisation failed");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [activeTheme],
  );

  const [suggested, setSuggested] = useState<{ name: string; kind: string }[]>([]);
  const noteSource = note ? `${note.title} ${note.content} ${note.transcript} ${transcript}` : "";
  const availableConcepts = note
    ? findConcepts(noteSource).filter(
      (concept) => !note.diagrams.some((diagram) => diagram.kind === concept.id || diagram.label === concept.label),
    )
    : [];
  const diagramSuggestions = suggested.filter(
    (suggestion) =>
      !note?.diagrams.some(
        (diagram) =>
          diagram.kind === suggestion.kind ||
          diagram.label.toLocaleLowerCase().includes(suggestion.name.toLocaleLowerCase()),
      ),
  );
  const diagramOptions = [
    ...diagramSuggestions.map((suggestion) => ({ id: suggestion.kind, label: suggestion.name })),
    ...availableConcepts.map((concept) => ({ id: concept.id, label: concept.label })),
  ].filter(
    (concept, index, all) =>
      all.findIndex((item) => item.id === concept.id || item.label === concept.label) === index,
  );
  const hasFormattedContent = Boolean(
    note?.content.split("\n").some((line) => /^(?:#{1,3} |\*\*.+\*\*|[-•] )/.test(line.trim())) || note?.content.includes("=="),
  );

  const addDiagram = useCallback(
    (kind: string, label: string) => {
      ensureActivePageLoaded();
      if (!noteRef.current) return;
      const preset = concepts.find((concept) => concept.id === kind);
      const diagram = preset
        ? { kind: preset.id, label: preset.label }
        : topicDiagram(label, `${noteRef.current.content}\n${noteRef.current.transcript}`);
      change("diagrams", [...noteRef.current.diagrams, diagram]);
      setOpenMenu("none");
    },
    [change, ensureActivePageLoaded],
  );

  const deleteCurrentNote = useCallback(async () => {
    const target = noteRef.current;
    if (!target) return;
    try {
      if (target.id > 0) await api(`/notes/${target.id}`, { method: "DELETE" });
      if (target.id < 0) {
        setDraftNotes((prev) => prev.filter((d) => d.id !== target.id));
        setCatalog((prev) => {
          const nextMeta = { ...prev.noteMeta };
          delete nextMeta[String(target.id)];
          return { ...prev, noteMeta: nextMeta };
        });
      }
      setNote(null);
      setTranscript("");
      setPendingSend(null);
      await loadNotes();
      setCoverPhase("front");
      setOpenMenu("none");
      setStatusNote(`Deleted "${target.title || "Untitled note"}".`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete note");
    }
  }, [loadNotes]);

  const download = useCallback(
    (format: "txt" | "md") => {
      const target = noteRef.current;
      if (!target) return;
      const header = `${target.title} (${activeNotebook} · ${currentPageNumber})\n\n`;
      const text = `${header}${target.content}${target.diagrams.map((d) => `\n\n[Diagram: ${d.label}]`).join("")}`;
      const blob = new Blob([text], { type: "text/plain" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${target.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "note"}-${currentPageNumber}.${format}`;
      link.click();
      URL.revokeObjectURL(link.href);
      setOpenMenu("none");
    },
    [activeNotebook, currentPageNumber],
  );

  const duplicate = useCallback(async () => {
    const target = noteRef.current;
    if (!target) return;
    try {
      const nextNum = getNextPageNumberForNotebook(
        catalogRef.current,
        activeNotebook,
        notesRef.current.map((item) => item.id),
      );
      const copy = (await api("/notes", {
        method: "POST",
        body: JSON.stringify({ ...target, id: undefined, title: `${target.title} (copy)` }),
      })) as Note;
      setCatalog((prev) => ({
        ...prev,
        noteMeta: { ...prev.noteMeta, [String(copy.id)]: { notebook: activeNotebook, pageNumber: nextNum } },
      }));
      setDraftPageNumber(nextNum);
      setNote(copy);
      await loadNotes();
      setOpenMenu("none");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not duplicate note");
    }
  }, [activeNotebook, loadNotes]);

  const executeConfirmedSend = useCallback(async () => {
    const target = noteRef.current;
    const pending = pendingSendRef.current;
    if (!target || !pending) return;

    const payloadTitle = `${target.title} (${activeNotebook} · #${currentPageNumber})`;
    const payloadBody = `${payloadTitle}\n\n${target.content}${target.diagrams.length ? `\n\nDiagrams: ${target.diagrams.map((d) => d.label).join(", ")}` : ""}`;

    if (pending.method === "email") {
      const mailtoTo = pending.target && pending.target.includes("@") ? encodeURIComponent(pending.target) : "";
      window.location.href = `mailto:${mailtoTo}?subject=${encodeURIComponent(payloadTitle)}&body=${encodeURIComponent(payloadBody)}`;
      setStatusNote(`Opened email draft for "${target.title}".`);
    } else if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: payloadTitle, text: payloadBody });
        setStatusNote(`Shared "${target.title}".`);
      } catch {
        await navigator.clipboard?.writeText(payloadBody);
        setStatusNote(`Copied "${target.title}" to clipboard for sending.`);
      }
    } else {
      await navigator.clipboard?.writeText(payloadBody);
      setStatusNote(`Copied "${target.title}" to clipboard — ready to paste & send.`);
    }
    setPendingSend(null);
  }, [activeNotebook, currentPageNumber]);

  // Updates BOTH the active notebook cover colour/pattern AND open sheet paper theme
  const applyTheme = useCallback(
    (theme: Theme) => {
      setCatalog((prev) => ({
        ...prev,
        notebookThemes: { ...prev.notebookThemes, [activeNotebook]: theme },
      }));
      if (noteRef.current) {
        change("theme", theme);
      }
      setStatusNote(`Theme set to ${themes.find((t) => t.id === theme)?.name ?? theme}.`);
    },
    [activeNotebook, change],
  );

  const applyHandwriting = useCallback(
    (handwriting: Hand) => {
      if (noteRef.current) {
        change("handwriting", handwriting);
      } else {
        createBlankPage(catalogRef.current.activeNotebook);
        setNote((prev) => (prev ? { ...prev, handwriting } : prev));
      }
    },
    [change, createBlankPage],
  );

  // Live pen writing typewriter animation + paper scratch sound
  const rawWritingTarget = demoWriteText || interimVoice.trim() || recentTypedText;

  useEffect(() => {
    if (!rawWritingTarget) {
      setRevealedCount(0);
      return;
    }
    if (revealedCount >= rawWritingTarget.length) {
      if (revealedCount > rawWritingTarget.length) {
        setRevealedCount(rawWritingTarget.length);
      }
      return;
    }
    const nextChar = rawWritingTarget.charAt(revealedCount);
    const strokeDelayMs = /[oijOIJ0adgqe!]/.test(nextChar) ? 58 : 34;
    const timer = window.setTimeout(() => {
      setRevealedCount((prev) => Math.min(rawWritingTarget.length, prev + 1));
      if (!mutedRef.current && !speakingRef.current) {
        playWritingScratchSound();
      }
    }, strokeDelayMs);
    return () => window.clearTimeout(timer);
  }, [rawWritingTarget, revealedCount]);

  function startDemoWriting() {
    openBookWithAnimation();
    setActivePenZone("body");
    const sample = "Cellular respiration converts glucose into ATP inside mitochondria.";
    setRevealedCount(0);
    setDemoWriteText(sample);
    window.setTimeout(() => {
      setDemoWriteText((curr) => (curr === sample ? "" : curr));
    }, 3200);
  }

  function applyVoiceDeleteEdit(target: "word" | "sentence" | "line" | "all") {
    const active = ensureActivePageLoaded() ?? noteRef.current;
    if (!active) return;
    const current = active.content ?? "";
    const phraseToRemove = lastSpokenPhraseRef.current.trim();
    let updated = current;
    let removedSpokenPhrase = false;
    if (target === "all") {
      updated = "";
    } else if (target === "line") {
      const trimmed = current.trimEnd();
      const phraseIndex = phraseToRemove
        ? trimmed.toLocaleLowerCase().lastIndexOf(phraseToRemove.toLocaleLowerCase())
        : -1;
      if (phraseIndex >= 0 && phraseIndex + phraseToRemove.length === trimmed.length) {
        updated = trimmed.slice(0, phraseIndex).trimEnd();
        removedSpokenPhrase = true;
      } else {
        const lines = current.split("\n");
        if (lines.length > 1) {
          lines.pop();
          updated = lines.join("\n");
        } else {
          const lastSentence = Math.max(trimmed.lastIndexOf("."), trimmed.lastIndexOf("!"), trimmed.lastIndexOf("?"));
          updated = lastSentence >= 0
            ? trimmed.slice(0, lastSentence + 1).trimEnd()
            : trimmed.replace(/\s+\S+$/, "");
        }
      }
    } else if (target === "sentence") {
      const trimmed = current.trimEnd();
      const lastBreak = Math.max(
        trimmed.lastIndexOf("."),
        trimmed.lastIndexOf("!"),
        trimmed.lastIndexOf("?"),
        trimmed.lastIndexOf("\n"),
      );
      updated = lastBreak >= 0 ? trimmed.slice(0, lastBreak + 1).trimEnd() : "";
    } else {
      // Remove last word or trailing punctuation token cleanly
      updated = current.replace(/[ \t]+$/, "").replace(/(?:\S+)$/, "").replace(/[ \t]+$/, "");
    }
    change("content", updated);
    if (target === "line") {
      if (removedSpokenPhrase && phraseToRemove) {
        const transcript = transcriptRef.current;
        const phraseIndex = transcript.toLocaleLowerCase().lastIndexOf(phraseToRemove.toLocaleLowerCase());
        if (phraseIndex >= 0 && phraseIndex + phraseToRemove.length === transcript.trimEnd().length) {
          setTranscript(transcript.slice(0, phraseIndex).trimEnd());
        }
      }
      lastSpokenPhraseRef.current = "";
    }
    setActivePenZone("body");
    setRecentTypedText("");
    setStatusNote(target === "all" ? "Cleared page." : `Removed last ${target}.`);
  }

  function applyVoiceTextEdit(action: "highlight" | "erase", targetText: string): number {
    const active = ensureActivePageLoaded() ?? noteRef.current;
    const target = targetText.trim();
    if (!active || !target) return 0;
    const escaped = target
      .split(/\s+/)
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+");
    const targetPattern = action === "highlight"
      ? new RegExp(`(^|[^A-Za-z0-9_=])(${escaped})(?=$|[^A-Za-z0-9_=])`, "gi")
      : new RegExp(`(^|[^A-Za-z0-9_])(?:==)?(${escaped})(?:==)?(?=$|[^A-Za-z0-9_])`, "gi");
    const matches = [...active.content.matchAll(targetPattern)];
    if (!matches.length) return 0;
    const updated = active.content
      .replace(targetPattern, (_match, prefix: string, found: string) =>
        action === "highlight" ? `${prefix}==${found}==` : prefix,
      )
      .replace(/[ \t]{2,}/g, " ")
      .replace(/ +([,.;!?])/g, "$1")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^[ \t]+|[ \t]+$/gm, "");
    change("content", updated);
    setActivePenZone("body");
    setRecentTypedText("");
    return matches.length;
  }

  function appendWrittenLine(rawChunk: string) {
    if (!rawChunk) return;
    lastSpokenPhraseRef.current = rawChunk.trim();
    dirtyRef.current = true;
    setShowWelcome(false);
    setActivePenZone("body");
    if (!noteRef.current) createBlankPage(catalogRef.current.activeNotebook);
    setRevealedCount(0);
    setRecentTypedText(rawChunk);
    window.setTimeout(() => {
      setRecentTypedText((curr) => (curr === rawChunk ? "" : curr));
    }, 2000);

    setTranscript((prev) => `${prev ? `${prev.trim()} ` : ""}${rawChunk.trim()}`.trim());
    setNote((prev) => {
      const base = prev ?? {
        id: 0,
        title: "",
        content: "",
        transcript: "",
        theme: activeTheme,
        handwriting: "cursive" as Hand,
        diagrams: [],
        updated_at: new Date().toISOString(),
      };
      const existing = base.content;
      let nextContent = "";
      if (!existing) {
        nextContent = rawChunk.replace(/^[ \t]+/, "");
      } else if (/^[.,!?;:)\]]/.test(rawChunk)) {
        // Spoken punctuation attaches cleanly without a leading space or newline break
        nextContent = `${existing.replace(/[ \t]+$/, "")}${rawChunk}`;
      } else if (rawChunk.startsWith("\n")) {
        nextContent = `${existing.replace(/[ \t]+$/, "")}${rawChunk}`;
      } else if (/[\s\n("-]$/.test(existing)) {
        nextContent = `${existing}${rawChunk}`;
      } else {
        // Auto-capitalize only at start of sentence; keep natural continuous keyboard-style flow
        const prevTrimmed = existing.trimEnd();
        const atSentenceStart = !prevTrimmed || /[.!?\n]$/.test(prevTrimmed);
        const chunk = atSentenceStart
          ? rawChunk.charAt(0).toUpperCase() + rawChunk.slice(1)
          : rawChunk;
        nextContent = `${existing} ${chunk}`;
      }

      const updated: Note = {
        ...base,
        content: nextContent,
        transcript: `${base.transcript ? `${base.transcript.trim()} ` : ""}${rawChunk.trim()}`.trim(),
        updated_at: new Date().toISOString(),
      };
      if (updated.id < 0) {
        setDraftNotes((list) => list.map((d) => (d.id === updated.id ? updated : d)));
      }
      return updated;
    });
  }

  // Always-on continuous keyboard-like voice dictation driving the ONE NoteBloom Orb
  const stopMeter = useCallback(() => {
    if (stopMeterRef.current) {
      stopMeterRef.current();
      stopMeterRef.current = null;
    }
    setVoiceLevel(0);
  }, []);

  const scheduleContinuousRestart = useCallback(() => {
    if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
    if (!alwaysOnRef.current || !activeMicRef.current || speakingRef.current || !mountedRef.current) return;
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null;
      if (alwaysOnRef.current && activeMicRef.current && !speakingRef.current && mountedRef.current) {
        startListeningRef.current();
      }
    }, 180);
  }, []);

  const speakFeedback = useCallback(
    (text: string, resumeAfter = true) => {
      if (!text.trim()) return;
      setStatusNote(text);
      if (mutedRef.current || !hasUserTapped()) {
        speakingRef.current = false;
        setSpeaking(false);
        if (resumeAfter && alwaysOnRef.current && activeMicRef.current) scheduleContinuousRestart();
        return;
      }
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      stopMeter();
      service.stopListening();
      speakingRef.current = true;
      setSpeaking(true);

      let completed = false;
      const doneSpeaking = () => {
        if (completed || !mountedRef.current) return;
        completed = true;
        if (greetSafetyTimerRef.current !== null) {
          window.clearTimeout(greetSafetyTimerRef.current);
          greetSafetyTimerRef.current = null;
        }
        speakingRef.current = false;
        setSpeaking(false);
        if (resumeAfter && alwaysOnRef.current && activeMicRef.current) {
          scheduleContinuousRestart();
        }
      };

      greetSafetyTimerRef.current = window.setTimeout(
        doneSpeaking,
        Math.max(3200, text.length * 68),
      );

      service.speak(
        text,
        resolveVoiceLocale("en"),
        {
          onStart: () => {
            speakingRef.current = true;
            setSpeaking(true);
          },
          onEnd: doneSpeaking,
          onError: doneSpeaking,
          onNoVoice: doneSpeaking,
        },
        { rate: 1.16 },
      );
    },
    [scheduleContinuousRestart, service, stopMeter],
  );

  const stopVoiceAssistant = useCallback(() => {
    voiceIntentRequestRef.current += 1;
    setIsInterpretingVoice(false);
    alwaysOnRef.current = false;
    activeMicRef.current = false;
    speakingRef.current = false;
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (greetSafetyTimerRef.current !== null) {
      window.clearTimeout(greetSafetyTimerRef.current);
      greetSafetyTimerRef.current = null;
    }
    stopMeter();
    service.stopListening();
    service.stopSpeaking();
    setListening(false);
    setSpeaking(false);
    setInterimVoice("");
  }, [service, stopMeter]);

  const startVoiceListening = useCallback(() => {
    if (!mountedRef.current || speakingRef.current) return;
    if (!service.isSupported()) {
      setError("Voice recognition isn't supported here. Try Microsoft Edge or Google Chrome.");
      alwaysOnRef.current = false;
      activeMicRef.current = false;
      setListening(false);
      return;
    }
    alwaysOnRef.current = true;
    activeMicRef.current = true;
    setError("");
    setListening(true);

    const started = service.startListening(resolveVoiceLocale("en"), {
      onAudioReady: () => {
        consecutiveVoiceErrorsRef.current = 0;
      },
      onAudioLevel: (level) => {
        if (mountedRef.current && activeMicRef.current && !speakingRef.current) setVoiceLevel(level);
      },
      onInterim: (interim) => {
        if (!mountedRef.current) return;
        consecutiveVoiceErrorsRef.current = 0;
        if (interim === "Transcribing speech…") {
          setInterimVoice("");
          setStatusNote("Writing your last words…");
          return;
        }
        setInterimVoice(interim);
        if (!mutedRef.current && interim.trim().length > 0) {
          playWritingScratchSound();
        }
        setVoiceLevel((prev) => Math.max(prev, 0.45));
      },
      onFinal: (finalText) => {
        if (!mountedRef.current) return;
        consecutiveVoiceErrorsRef.current = 0;
        setInterimVoice("");
        handleSpokenInputRef.current(finalText);
      },
      onError: (voiceErr) => {
        if (!mountedRef.current) return;
        setInterimVoice("");
        if (voiceErr.code === "network") {
          setStatusNote(`${voiceErr.message} ${voiceErr.fix ?? "I’m still listening; please try again."}`);
          return;
        }
        const isTransient = voiceErr.code === "no-speech" || voiceErr.code === "aborted";
        consecutiveVoiceErrorsRef.current += 1;
        if (isTransient && consecutiveVoiceErrorsRef.current < 3) {
          if (alwaysOnRef.current && activeMicRef.current && !speakingRef.current) {
            scheduleContinuousRestart();
          }
          return;
        }
        stopMeter();
        setListening(false);
        alwaysOnRef.current = false;
        activeMicRef.current = false;
        setVoiceActive(false);
        if (restartTimerRef.current !== null) {
          window.clearTimeout(restartTimerRef.current);
          restartTimerRef.current = null;
        }
        setError(voiceErr.fix ? `${voiceErr.message} ${voiceErr.fix}` : voiceErr.message);
      },
      onEnd: () => {
        if (!mountedRef.current) return;
        setInterimVoice("");
        if (alwaysOnRef.current && activeMicRef.current && !speakingRef.current) {
          scheduleContinuousRestart();
        } else if (!alwaysOnRef.current) {
          stopMeter();
          setListening(false);
        }
      },
    });

    if (!started && alwaysOnRef.current && activeMicRef.current && !speakingRef.current) {
      scheduleContinuousRestart();
    }
  }, [scheduleContinuousRestart, service, stopMeter]);

  startListeningRef.current = startVoiceListening;

  // Keep voice idle until the user explicitly starts dictation.
  useEffect(() => {
    mountedRef.current = true;
    alwaysOnRef.current = false;
    activeMicRef.current = false;
    setVoiceActive(false);
    setListening(false);
    setStatusNote("Press Start to dictate. Press Pause when you're done.");

    return () => {
      mountedRef.current = false;
      alwaysOnRef.current = false;
      activeMicRef.current = false;
      speakingRef.current = false;
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
      if (greetSafetyTimerRef.current !== null) window.clearTimeout(greetSafetyTimerRef.current);
      if (typingPulseTimerRef.current !== null) window.clearTimeout(typingPulseTimerRef.current);
      if (stopMeterRef.current) stopMeterRef.current();
      service.stopListening();
      service.stopSpeaking();
    };
  }, [introGreeting, service]);

  handleSpokenInputRef.current = (rawText: string, interpreted = false) => {
    const command = parseNoteBloomVoiceCommand(rawText, {
      awaitingSendConfirm: Boolean(pendingSendRef.current),
    });

    switch (command.type) {
      case "route":
        stopVoiceAssistant();
        onVoiceCommand?.(command.action);
        return;

      case "confirm_send":
        void executeConfirmedSend().then(() => speakFeedback("Sent your notebook page."));
        return;

      case "cancel_send":
        setPendingSend(null);
        speakFeedback("Cancelled sending.");
        return;

      case "stop_listening":
        stopVoiceAssistant();
        setVoiceActive(false);
        setStatusNote("Live voice paused. Tap Start live voice anytime.");
        return;

      case "chat":
        speakFeedback(command.reply);
        return;

      case "open_book":
        openBookWithAnimation();
        setToolsOpen(false);
        speakFeedback(`Opened ${activeNotebook}.`);
        return;

      case "close_book":
      case "front_cover":
        setNbSidebarOpen(true);
        setToolsOpen(false);
        speakFeedback("Opened your notebooks sidebar.");
        return;

      case "demo_write":
        startDemoWriting();
        speakFeedback("Writing sample line with live pen.");
        return;

      case "set_pen_color":
        updatePenColor(command.color);
        speakFeedback(`Switched pen colour to ${command.label}.`);
        return;

      case "highlight_text": {
        const count = applyVoiceTextEdit("highlight", command.text);
        speakFeedback(count ? `Highlighted “${command.text}” on the page.` : `I couldn't find “${command.text}” on this page.`);
        return;
      }

      case "erase_text": {
        const count = applyVoiceTextEdit("erase", command.text);
        speakFeedback(count ? `Erased “${command.text}” from the page.` : `I couldn't find “${command.text}” on this page.`);
        return;
      }

      case "create_notebook": {
        const created = handleCreateNotebook(command.name, true);
        speakFeedback(`Created and opened folder ${created}.`);
        return;
      }

      case "rename_notebook": {
        const renamed = renameActiveNotebook(command.name);
        speakFeedback(`Renamed folder to ${renamed}.`);
        return;
      }

      case "select_notebook": {
        const opened = selectNotebook(command.name, true);
        if (opened) {
          setToolsOpen(false);
          speakFeedback(`Opened ${opened}.`);
        } else {
          speakFeedback(`I couldn't find a folder named ${command.name}.`);
        }
        return;
      }

      case "new_page": {
        const num = createBlankPage(activeNotebook);
        openBookWithAnimation();
        speakFeedback(`Opened new note ${num} in ${activeNotebook}.`);
        return;
      }

      case "goto_page": {
        const pages = activeNotebookPages;
        if (pages.length === 0) {
          openBookWithAnimation();
          speakFeedback("You're on page 1.");
          return;
        }
        const currentIdx = pages.findIndex((p) => p.note.id === noteRef.current?.id);
        let nextIdx = 0;
        if (command.target === "next") nextIdx = currentIdx >= 0 ? Math.min(pages.length - 1, currentIdx + 1) : 0;
        else if (command.target === "prev") nextIdx = currentIdx > 0 ? currentIdx - 1 : 0;
        else if (command.target === "last") nextIdx = pages.length - 1;
        else if (command.target === "first") nextIdx = 0;
        else {
          const exactIdx = pages.findIndex((p) => p.pageNumber === command.target);
          nextIdx = exactIdx >= 0 ? exactIdx : Math.min(pages.length - 1, Math.max(0, command.target - 1));
        }
        const target = pages[nextIdx];
        if (target) {
          openNoteRecord(target.note);
          setCoverPhase("open");
          speakFeedback(`Turned to ${target.pageNumber}.`);
        }
        return;
      }

      case "set_title":
        ensureActivePageLoaded();
        if (coverPhaseRef.current !== "open") openBookWithAnimation();
        setActivePenZone("heading");
        change("title", command.title);
        speakFeedback(`Heading set to ${command.title}.`);
        return;

      case "set_page_theme":
        applyTheme(command.theme);
        speakFeedback(`Applied ${themes.find((t) => t.id === command.theme)?.name ?? command.theme}.`);
        return;

      case "set_handwriting":
        if (coverPhaseRef.current !== "open") openBookWithAnimation();
        applyHandwriting(command.handwriting);
        speakFeedback(`Switched handwriting to ${hands.find((h) => h.id === command.handwriting)?.name ?? command.handwriting}.`);
        return;

      case "add_diagram":
        void generateDiagramForTopic(command.topic).then((label) => {
          speakFeedback(`Added ${label} diagram to your page.`);
        });
        return;

      case "organise":
        void organise(command.mode).then((ok) => {
          if (ok) {
            speakFeedback(
              command.mode === "summary"
                ? "Added summary to your page."
                : command.mode === "key_points"
                  ? "Extracted key points."
                  : "Organised your notebook page.",
            );
          }
        });
        return;

      case "save":
        void save().then((saved) => {
          if (saved) speakFeedback(`Saved ${saved.title}.`);
        });
        return;

      case "send":
        ensureActivePageLoaded();
        if (!noteRef.current) {
          speakFeedback("Open the notebook first before sending.");
          return;
        }
        setPendingSend({
          target: command.target,
          method: command.target?.includes("@") || /email/i.test(rawText) ? "email" : "share",
        });
        speakFeedback(`Ready to send ${noteRef.current.title}. Say confirm to send or cancel.`);
        return;

      case "copy":
        if (noteRef.current) {
          void navigator.clipboard?.writeText(`${noteRef.current.title}\n\n${noteRef.current.content}`);
          speakFeedback("Copied note to clipboard.");
        }
        return;

      case "download":
        if (!noteRef.current) {
          speakFeedback("Open a page first to export.");
          return;
        }
        if (command.format === "pdf") {
          window.print();
          speakFeedback("Opened print and PDF export.");
        } else {
          download(command.format);
          speakFeedback(`Downloaded ${command.format.toUpperCase()} file.`);
        }
        return;

      case "delete_page":
        if (!noteRef.current) {
          speakFeedback("No note page is open.");
          return;
        }
        if (window.confirm(`Delete "${noteRef.current.title || "Untitled note"}"?`)) {
          void deleteCurrentNote().then(() => speakFeedback("Deleted page."));
        } else {
          speakFeedback("Kept the page.");
        }
        return;

      case "delete_edit":
        applyVoiceDeleteEdit(command.target);
        scheduleContinuousRestart();
        return;

      case "dictate": {
        if (interpreted) {
          if (command.text) appendWrittenLine(command.text);
          scheduleContinuousRestart();
          return;
        }
        const commandLike = /^(?:(?:please\s+)?(?:can|could|would)\s+you\s+)?(?:change|switch|set|use|make|create|add|generate|draw|build|insert|show|open|close|shut|turn|go\s+to|new|delete|remove|erase|highlight|mark|emphasize|save|send|share|export|download|print|organize|organise|summarize|summarise|extract|copy)\b/i.test(rawText.trim());
        if (!commandLike) {
          const noteText = command.text || rawText.trim();
          if (noteText) {
            appendWrittenLine(noteText);
            setStatusNote(`Wrote: “${noteText}”`);
          }
          scheduleContinuousRestart();
          return;
        }
        {
          const requestId = ++voiceIntentRequestRef.current;
          setIsInterpretingVoice(true);
          setStatusNote("Understanding what you said…");
          void api("/voice-intent", {
            method: "POST",
            body: JSON.stringify({ text: rawText, language: "en" }),
          })
            .then((result: { intent: string; text?: string; command?: string; message?: string }) => {
              if (!mountedRef.current || requestId !== voiceIntentRequestRef.current) return;
              setIsInterpretingVoice(false);
              if (result.intent === "note" && result.text?.trim()) {
                appendWrittenLine(result.text.trim());
                setStatusNote(`Wrote: “${result.text.trim()}”`);
                scheduleContinuousRestart();
                return;
              }
              if (result.intent === "command" && result.command?.trim()) {
                const parsed = parseNoteBloomVoiceCommand(result.command);
                if (parsed.type !== "dictate") {
                  handleSpokenInputRef.current(result.command, true);
                  return;
                }
              }
              const message = result.message || "I couldn't match that to a voice action. Please say it another way.";
              setStatusNote(message);
              speakFeedback(message);
            })
            .catch(() => {
              if (!mountedRef.current || requestId !== voiceIntentRequestRef.current) return;
              setIsInterpretingVoice(false);
              appendWrittenLine(command.text || rawText);
              scheduleContinuousRestart();
            });
        }
      }
    }
  };

  // Welcome greeting pen animation on the themed lined notebook
  useEffect(() => {
    if (!showWelcome) return;
    if (welcomeRevealed >= introGreeting.length) {
      const doneTimer = window.setTimeout(() => {
        setShowWelcome(false);
      }, 1600);
      return () => window.clearTimeout(doneTimer);
    }
    const nextChar = introGreeting.charAt(welcomeRevealed);
    const delayMs = /[oijOIJ0adgqe!]/.test(nextChar) ? 115 : 56;
    const timer = window.setTimeout(() => {
      setWelcomeRevealed((prev) => Math.min(introGreeting.length, prev + 1));
      if (!mutedRef.current && hasUserTapped() && !speakingRef.current) {
        playWritingScratchSound();
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [introGreeting, showWelcome, welcomeRevealed]);

  // Escape always exits freehand drawing/highlighter/eraser back to text mode
  useEffect(() => {
    if (drawTool === "text") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawTool("text");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawTool]);

  function handleStartOrResumeRecording() {
    markUserTapped();
    setShowWelcome(false);
    speakingRef.current = false;
    setSpeaking(false);
    service.stopSpeaking();
    alwaysOnRef.current = true;
    activeMicRef.current = true;
    setVoiceActive(true);
    setStatusNote(introGreeting);
    startVoiceListening();
  }

  function handleStopLiveVoice() {
    voiceIntentRequestRef.current += 1;
    setIsInterpretingVoice(false);
    setVoiceActive(false);
    stopVoiceAssistant();
    setStatusNote("Live voice paused. Tap Start live voice anytime.");
  }

  function toggleFavoriteNote(noteId: number) {
    if (noteId <= 0) return;
    setCatalog((prev) => {
      const current = prev.favoriteNoteIds ?? [];
      const exists = current.includes(noteId);
      const next = exists ? current.filter((id) => id !== noteId) : [...current, noteId];
      return { ...prev, favoriteNoteIds: next };
    });
  }

  function toggleFavoriteFolder(nbName: string) {
    setCatalog((prev) => {
      const current = prev.favoriteFolders ?? [];
      const exists = current.includes(nbName);
      const next = exists ? current.filter((f) => f !== nbName) : [...current, nbName];
      return { ...prev, favoriteFolders: next };
    });
  }

  const sidebarNotes: SidebarNoteItem[] = useMemo(() => {
    return allNotes.map((item) => {
      const meta = catalog.noteMeta[String(item.id)];
      return {
        id: item.id,
        title: item.title,
        updated_at: item.updated_at,
        notebook: meta?.notebook || DEFAULT_NOTEBOOK_NAME,
        pageNumber: meta?.pageNumber || 1,
      };
    });
  }, [allNotes, catalog.noteMeta]);

  const revealedWritingDraft = rawWritingTarget.slice(0, revealedCount);
  const activeStrokeChar =
    revealedWritingDraft.slice(-1) ||
    interimVoice.trim().slice(-1) ||
    lastTypedChar ||
    "o";
  const isActivelyAnimatingPen = Boolean(
    typingPulse ||
    demoWriteText ||
    recentTypedText ||
    interimVoice.trim().length > 0 ||
    (rawWritingTarget.length > 0 && revealedCount < rawWritingTarget.length),
  );

  const orbState: "idle" | "listening" | "thinking" | "speaking" = speaking
    ? "speaking"
    : busy || isInterpretingVoice
      ? "thinking"
      : listening || isActivelyAnimatingPen
        ? "listening"
        : "idle";

  const orbIntensity = isActivelyAnimatingPen ? Math.max(voiceLevel, 0.58) : voiceLevel;
  const currentIdxInNotebook = activeNotebookPages.findIndex((p) => p.note.id === note?.id);

  function goRelativePage(delta: -1 | 1) {
    if (activeNotebookPages.length === 0) return;
    const targetIdx =
      currentIdxInNotebook >= 0
        ? Math.min(activeNotebookPages.length - 1, Math.max(0, currentIdxInNotebook + delta))
        : 0;
    const target = activeNotebookPages[targetIdx];
    if (target) {
      openNoteRecord(target.note);
      setCoverPhase("open");
    }
  }

  function toggleMenu(menu: Exclude<StudioRibbonTab, "none">) {
    setOpenMenu((prev) => (prev === menu ? "none" : menu));
  }

  const activeNotebookSize: NotebookSizeId =
    catalog.notebookSizes?.[activeNotebook] ?? "college";

  function updateActiveNotebookSize(nextSize: NotebookSizeId) {
    setCatalog((prev) => ({
      ...prev,
      notebookSizes: { ...prev.notebookSizes, [activeNotebook]: nextSize },
    }));
    const label = NOTEBOOK_SIZE_OPTIONS.find((s) => s.id === nextSize)?.title ?? nextSize;
    setStatusNote(`Notebook format set to ${label}.`);
  }

  function recordSnapshot(label: string) {
    const current = noteRef.current;
    if (!current || !current.content.trim()) return;
    const snap: PageVersionSnapshot = {
      id: `snap-${Date.now()}`,
      label,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      title: current.title,
      content: current.content,
    };
    setSnapshots((prev) => [snap, ...prev.slice(0, 7)]);
  }

  function createBookWithSelectedTheme(rawName: string, chosenTheme: Theme, chosenSize: NotebookSizeId) {
    const clean = rawName.trim() || `Folder ${catalog.notebooks.length + 1}`;
    const existing = catalog.notebooks.find((n) => n.toLowerCase() === clean.toLowerCase());
    const finalName = existing || clean;
    setCatalog((prev) => ({
      ...prev,
      notebooks: prev.notebooks.includes(finalName) ? prev.notebooks : [...prev.notebooks, finalName],
      activeNotebook: finalName,
      notebookThemes: { ...prev.notebookThemes, [finalName]: chosenTheme },
      notebookSizes: { ...prev.notebookSizes, [finalName]: chosenSize },
    }));
    createBlankPage(finalName, chosenTheme);
    setTranslatedPreview("");
    setCoverPhase("open");
  }

  function deleteNotebookFromShelf(nbName: string) {
    setCatalog((prev) => {
      const remaining = prev.notebooks.filter((n) => n !== nbName);
      if (remaining.length === 0) {
        remaining.push(DEFAULT_NOTEBOOK_NAME);
      }
      const nextThemes = { ...prev.notebookThemes };
      delete nextThemes[nbName];
      const nextActive = prev.activeNotebook === nbName ? remaining[0] : prev.activeNotebook;
      return {
        ...prev,
        notebooks: remaining,
        activeNotebook: nextActive,
        notebookThemes: nextThemes,
      };
    });
    if (activeNotebook === nbName) {
      setNote(null);
      setToolsOpen(false);
    }
    setStatusNote(`Removed "${nbName}" folder.`);
  }

  function applyMicrosoftFormat(prefix: string, suffix = "", asLinePrefix = false) {
    ensureActivePageLoaded();
    setDrawTool("text");
    setEditingContent(true);
    const el = editor.current;
    const current = noteRef.current?.content ?? "";
    if (!el) {
      const appended = asLinePrefix
        ? `${current ? `${current}\n` : ""}${prefix}Text`
        : `${current ? `${current} ` : ""}${prefix}text${suffix}`;
      change("content", appended);
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const selected = current.slice(start, end);
    let inserted = "";
    if (asLinePrefix) {
      const linePrefixNeedsBreak = start > 0 && current[start - 1] !== "\n" ? "\n" : "";
      inserted = `${linePrefixNeedsBreak}${prefix}${selected || "Item"}`;
    } else {
      inserted = `${prefix}${selected || "text"}${suffix}`;
    }
    const updated = current.slice(0, start) + inserted + current.slice(end);
    change("content", updated);
    window.requestAnimationFrame(() => {
      el.focus();
      const caret = start + inserted.length;
      el.setSelectionRange(caret, caret);
    });
  }

  function handleClearFormatting() {
    ensureActivePageLoaded();
    const current = noteRef.current?.content ?? "";
    if (!current.trim()) return;
    recordSnapshot("Before clear formatting");
    const cleaned = current
      .replace(/^#{1,3}\s+/gm, "")
      .replace(/(\*\*|__|==|~~)/g, "")
      .replace(/\*([^*\n]+)\*/g, "$1")
      .replace(/^>\s+/gm, "");
    change("content", cleaned);
    setStatusNote("Cleared markdown formatting while keeping your text.");
  }

  function insertNoteBlock(blockType: "table2" | "table3" | "date" | "divider" | "checklist" | "link") {
    ensureActivePageLoaded();
    setDrawTool("text");
    setEditingContent(true);
    const snippets: Record<typeof blockType, string> = {
      table2: "| Concept | Summary |\n| --- | --- |\n| Key Idea | Notes |",
      table3: "| Topic | Key Detail | Example |\n| --- | --- | --- |\n| Point 1 | Explanation | Sample |",
      date: `Date: ${new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`,
      divider: "---",
      checklist: "- [ ] Key task",
      link: "Reference: https://example.com",
    };
    const current = noteRef.current?.content ?? "";
    const sep = current.trim() ? "\n\n" : "";
    change("content", `${current.trimEnd()}${sep}${snippets[blockType]}`);
    setOpenMenu("none");
    setStatusNote(`Inserted ${blockType} block.`);
  }

  function handleInsertSymbol(sym: string) {
    ensureActivePageLoaded();
    setDrawTool("text");
    setEditingContent(true);
    const el = editor.current;
    const current = noteRef.current?.content ?? "";
    if (!el) {
      change("content", `${current}${sym}`);
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const updated = current.slice(0, start) + sym + current.slice(end);
    change("content", updated);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + sym.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function handleApplyTemplate(kind: NoteTemplateKind) {
    ensureActivePageLoaded();
    recordSnapshot("Before template");
    const templates: Record<NoteTemplateKind, { title: string; body: string }> = {
      cornell: {
        title: "Cornell Lecture Notes",
        body: "## Key Questions & Cues\n- Core concept:\n- Why it matters:\n\n---\n\n## Class Notes\n- Main explanation and details\n\n## Summary\n> Write a concise 2-sentence summary after class.",
      },
      lecture: {
        title: "Class Lecture Sheet",
        body: `Date: ${new Date().toLocaleDateString()}\n\n## Objectives\n- Understand core ideas\n\n## Key Points\n1. First topic\n2. Second topic\n\n## Homework & Follow-up\n- [ ] Review key definitions`,
      },
      lab: {
        title: "Lab Observation Report",
        body: "## Aim\nState the experiment goal.\n\n| Step | Observation | Measurement |\n| --- | --- | --- |\n| Trial 1 | Initial state | 0.0 |\n\n## Conclusion\n> Summarize verified results.",
      },
      checklist: {
        title: "Exam Revision Plan",
        body: "## Must-Know Chapters\n- [ ] Chapter 1 summary\n- [ ] Practice diagrams\n- [ ] Formula flashcards\n\n[IMPORTANT] Focus extra time on weak spots.",
      },
    };
    const chosen = templates[kind];
    if (!noteRef.current?.title.trim()) {
      change("title", chosen.title);
    }
    const existing = noteRef.current?.content.trim() || "";
    change("content", existing ? `${existing}\n\n${chosen.body}` : chosen.body);
    setOpenMenu("none");
    setStatusNote(`Applied ${chosen.title} template.`);
  }

  async function handleTranslatePage(lang: VoiceLangCode) {
    const source = noteRef.current?.content.trim() || noteRef.current?.title.trim() || "";
    if (!source) {
      setStatusNote("Write some notes first before translating.");
      return;
    }
    setTranslateBusy(true);
    try {
      const res = await translateWithoutGeminiApi(source.slice(0, 500), "en", lang);
      setTranslatedPreview(res.translated || res.formattedReply);
      setStatusNote(`Translated active note snippet to ${lang.toUpperCase()}.`);
    } catch {
      setStatusNote("Could not translate right now.");
    } finally {
      setTranslateBusy(false);
    }
  }

  function toggleChecklistLine(lineIndex: number) {
    const lines = (noteRef.current?.content ?? "").split("\n");
    const target = lines[lineIndex];
    if (!target) return;
    if (/^- \[ \] /.test(target.trim())) {
      lines[lineIndex] = target.replace("- [ ] ", "- [x] ");
    } else if (/^- \[(x|X)\] /.test(target.trim())) {
      lines[lineIndex] = target.replace(/- \[(?:x|X)\] /, "- [ ] ");
    }
    change("content", lines.join("\n"));
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setEmbeddedImages((prev) => [
          ...prev,
          { id: `img-${Date.now()}`, name: file.name, dataUrl: reader.result as string },
        ]);
        setOpenMenu("none");
        setStatusNote(`Inserted image "${file.name}".`);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  // Ensure a draft sheet exists underneath when opening/animating the A4 book cover
  const visiblePage: Note = note ?? {
    id: 0,
    title: "",
    content: "",
    transcript: "",
    theme: activeTheme,
    handwriting: "cursive",
    diagrams: [],
    updated_at: new Date().toISOString(),
  };

  return (
    <div
      className={`nb2-studio ${nbSidebarOpen ? "sidebar-open" : "sidebar-closed"}`}
      data-nb-theme={activeTheme}
      aria-label="NoteBloom digital notebook"
      onPointerDown={() => {
        markUserTapped();
        if (alwaysOnRef.current && activeMicRef.current && !listening && !speakingRef.current) {
          startVoiceListening();
        }
      }}
    >
      <NoteBloomSidebar
        notebooks={catalog.notebooks}
        activeNotebook={activeNotebook}
        activeNoteId={note?.id ?? 0}
        notes={sidebarNotes}
        favoriteNoteIds={catalog.favoriteNoteIds ?? []}
        favoriteFolders={catalog.favoriteFolders ?? []}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNewNote={() => {
          createBlankPage(activeNotebook, activeTheme);
          setCoverPhase("open");
          setToolsOpen(false);
        }}
        onNewPageInFolder={(nb) => {
          createBlankPage(nb);
          setCoverPhase("open");
          setToolsOpen(false);
        }}
        onSelectNote={(noteId) => {
          const found = allNotes.find((item) => item.id === noteId);
          if (found) {
            openNoteRecord(found);
            setShowWelcome(false);
            setCoverPhase("open");
            setToolsOpen(false);
          }
        }}
        onSelectNotebook={(nb) => {
          selectNotebook(nb, true);
          setShowWelcome(false);
          setToolsOpen(false);
        }}
        onCreateFolder={(name, theme, size) => createBookWithSelectedTheme(name, theme, size)}
        onToggleFavoriteNote={toggleFavoriteNote}
        onToggleFavoriteFolder={toggleFavoriteFolder}
        onDeleteFolder={deleteNotebookFromShelf}
        themes={themes}
      />

      <main className="nb2-main">
        {/* Clean minimal top bar */}
        <header className="nb2-topbar">
          <div className="nb2-topbar-left">
            <button
              type="button"
              className="nb2-icon-btn"
              onClick={() => setNbSidebarOpen((v) => !v)}
              aria-label={nbSidebarOpen ? "Hide sidebar" : "Show sidebar"}
              title={nbSidebarOpen ? "Hide sidebar" : "Show sidebar"}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="1.5" y="2.5" width="13" height="11" rx="2" stroke="currentColor" strokeWidth="1.35" />
                <path d="M5.75 2.5V13.5" stroke="currentColor" strokeWidth="1.35" />
              </svg>
              <span>{nbSidebarOpen ? "Hide sidebar" : "Sidebar"}</span>
            </button>

            <div className="nb2-breadcrumb">
              <span className="nb2-breadcrumb-folder">{activeNotebook}</span>
              <span className="nb2-breadcrumb-sep" aria-hidden="true">/</span>
              <div className="nb2-page-stepper" title="Page navigation">
                <button
                  type="button"
                  disabled={currentIdxInNotebook <= 0}
                  onClick={() => goRelativePage(-1)}
                  aria-label="Previous page"
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M7.5 2.5L4 6l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <span className="nb2-page-label">
                  Page {currentPageNumber}
                  {activeNotebookPages.length > 0 ? ` of ${activeNotebookPages.length}` : ""}
                </span>
                <button
                  type="button"
                  disabled={currentIdxInNotebook < 0 || currentIdxInNotebook >= activeNotebookPages.length - 1}
                  onClick={() => goRelativePage(1)}
                  aria-label="Next page"
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M4.5 2.5L8 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="nb2-add-page-pill"
                  onClick={() => createBlankPage(activeNotebook, activeTheme)}
                  aria-label="Add new page"
                  title="Add a new page to this notebook"
                >
                  + Page
                </button>
              </div>
            </div>
          </div>

          <div className="nb2-topbar-actions">
            {statusNote && <span className="nb2-status-pill">{statusNote}</span>}

            {drawTool !== "text" && (
              <button
                type="button"
                className="nb2-btn nb2-btn-primary"
                onClick={() => setDrawTool("text")}
              >
                Done Drawing
              </button>
            )}

            <button
              type="button"
              className={`nb2-btn ${commandsInfoOpen ? "active" : ""}`}
              onClick={() => setCommandsInfoOpen((v) => !v)}
              aria-label="Voice dictation and commands guide"
              title="Voice commands and punctuation guide"
            >
              Commands
            </button>

            <button
              type="button"
              className={`nb2-btn ${toolsOpen ? "active" : ""}`}
              aria-expanded={toolsOpen}
              onClick={() => setToolsOpen((v) => !v)}
            >
              Tools
            </button>

            <button
              type="button"
              className="nb2-btn"
              disabled={busy}
              onClick={() => {
                setShowWelcome(false);
                ensureActivePageLoaded();
                recordSnapshot("Before organise");
                void organise("organise");
              }}
            >
              {busy ? "Organising..." : "Organise"}
            </button>

            <button
              type="button"
              className="nb2-btn nb2-btn-primary"
              disabled={!note || busy}
              onClick={() => {
                recordSnapshot("Saved draft");
                void save();
              }}
            >
              {busy ? "Saving..." : "Save"}
            </button>

            <div className="nb2-export-wrap">
              <button
                type="button"
                className="nb2-btn"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((v) => !v)}
              >
                Export
              </button>
              {exportMenuOpen && (
                <div className="nb2-export-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      download("md");
                      setExportMenuOpen(false);
                    }}
                  >
                    Download Markdown (.md)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      download("txt");
                      setExportMenuOpen(false);
                    }}
                  >
                    Download Plain Text (.txt)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false);
                      window.print();
                    }}
                  >
                    Print / Save as PDF
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      if (note) {
                        void navigator.clipboard?.writeText(`${note.title}\n\n${note.content}`);
                        setStatusNote("Copied note to clipboard.");
                      }
                      setExportMenuOpen(false);
                    }}
                  >
                    Copy to Clipboard
                  </button>
                  <div className="nb2-export-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      ensureActivePageLoaded();
                      setExportMenuOpen(false);
                      setPendingSend({ method: "share" });
                    }}
                  >
                    Send or Share Note...
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {error && (
          <div role="alert" className="nb-error nb2-alert">
            {error}
          </div>
        )}

        {/* Ticksy-matched live always-on voice agent */}
        <NoteBloomRecorder
          active={voiceActive}
          listening={listening}
          speaking={speaking}
          writing={isActivelyAnimatingPen}
          userName={userName}
          agentReply={statusNote}
          voiceLevel={orbIntensity}
          orbState={orbState}
          muted={muted}
          interimTranscript={interimVoice}
          onStartVoice={handleStartOrResumeRecording}
          onStopVoice={handleStopLiveVoice}
          onToggleMute={() => {
            const next = !muted;
            mutedRef.current = next;
            setMuted(next);
            if (next) {
              service.stopSpeaking();
              speakingRef.current = false;
              setSpeaking(false);
              if (alwaysOnRef.current && activeMicRef.current && mountedRef.current) {
                scheduleContinuousRestart();
              }
            }
          }}
          onOpenCommandsInfo={() => setCommandsInfoOpen(true)}
        />

        {/* On-demand collapsible Studio Tools ribbon (keeps default editor serene and uncluttered) */}
        {toolsOpen && (
          <div className="nb2-tools-drawer">
            <NoteBloomCollegeRibbon
              activeTab={openMenu}
              onToggleTab={toggleMenu}
              handwriting={note?.handwriting ?? "cursive"}
              hands={hands}
              onChangeHandwriting={applyHandwriting}
              fontSize={fontSize}
              onChangeFontSize={setFontSize}
              textAlign={textAlign}
              onChangeTextAlign={setTextAlign}
              onFormatText={applyMicrosoftFormat}
              onClearFormatting={handleClearFormatting}
              onInsertBlock={insertNoteBlock}
              onInsertSymbol={handleInsertSymbol}
              onApplyTemplate={handleApplyTemplate}
              onUploadImage={handleImageUpload}
              customDiagramTopic={customDiagramTopic}
              onChangeDiagramTopic={setCustomDiagramTopic}
              onGenerateDiagram={(topic) => void generateDiagramForTopic(topic)}
              diagramOptions={diagramOptions}
              onAddDiagram={addDiagram}
              onDemoWrite={startDemoWriting}
              drawTool={drawTool}
              onChangeDrawTool={setDrawTool}
              penColor={penColor}
              penPresets={PEN_INK_PRESETS}
              onChangePenColor={updatePenColor}
              strokeWidth={strokeWidth}
              onChangeStrokeWidth={setStrokeWidth}
              hasInkStrokes={hasInkStrokes}
              onUndoInk={() => setInkUndoSignal((c) => c + 1)}
              onClearInk={() => setInkClearSignal((c) => c + 1)}
              activeTheme={activeTheme}
              themes={themes}
              onChangeTheme={applyTheme}
              paperRuling={paperRuling}
              onChangePaperRuling={setPaperRuling}
              busy={busy}
              organizerEngine={organizerEngine}
              onOrganise={(mode) => {
                recordSnapshot(`Before ${mode}`);
                void organise(mode);
              }}
              findQuery={findQuery}
              onChangeFindQuery={setFindQuery}
              translateBusy={translateBusy}
              translatedPreview={translatedPreview}
              onTranslatePage={(lang) => void handleTranslatePage(lang)}
              wordCount={visiblePage.content.trim() ? visiblePage.content.trim().split(/\s+/).length : 0}
              charCount={visiblePage.content.length}
              notebookSize={activeNotebookSize}
              onChangeNotebookSize={updateActiveNotebookSize}
              layoutMode={layoutMode}
              onChangeLayoutMode={setLayoutMode}
              activeNotebook={activeNotebook}
              activeNotebookPages={activeNotebookPages.map(({ note: item, pageNumber }) => ({
                id: item.id,
                title: item.title,
                pageNumber,
              }))}
              activeNoteId={note?.id ?? 0}
              onNewPage={() => {
                const nextNum = createBlankPage(activeNotebook, activeTheme);
                setCoverPhase("open");
                setToolsOpen(false);
                setStatusNote(`Opened new page ${nextNum}`);
              }}
              onSelectPage={(noteId) => {
                const found = activeNotebookPages.find((p) => p.note.id === noteId);
                if (found) {
                  openNoteRecord(found.note);
                  setCoverPhase("open");
                  setToolsOpen(false);
                }
              }}
              snapshots={snapshots}
              onRestoreSnapshot={(snap) => {
                ensureActivePageLoaded();
                change("title", snap.title);
                change("content", snap.content);
                setStatusNote(`Restored snapshot from ${snap.timestamp}.`);
              }}
              onDuplicatePage={() => void duplicate()}
              onDeletePage={() => {
                if (note && window.confirm(`Delete "${note.title || "Untitled note"}"?`)) {
                  void deleteCurrentNote();
                }
              }}
              onBackToShelf={() => {
                setToolsOpen(false);
                setNbSidebarOpen(true);
              }}
              hasActiveNote={Boolean(note)}
              onSavePage={() => {
                recordSnapshot("Saved draft");
                void save();
              }}
              onDownload={download}
              onPrintPdf={() => {
                setToolsOpen(false);
                window.print();
              }}
              onCopyText={() => {
                if (note) {
                  void navigator.clipboard?.writeText(`${note.title}\n\n${note.content}`);
                  setToolsOpen(false);
                  setStatusNote("Copied page to clipboard.");
                }
              }}
              onOpenShare={() => {
                ensureActivePageLoaded();
                setToolsOpen(false);
                setPendingSend({ method: "share" });
              }}
            />
          </div>
        )}

        {/* Confirmation card before external share/send */}
        {pendingSend && (
          <div className="nb-confirm-send nb2-confirm-send" role="region" aria-label="Confirm sending note">
            <div>
              <b>
                Send &quot;{visiblePage.title || "Untitled Note"}&quot; ({activeNotebook} · Page {currentPageNumber})
                {pendingSend.target ? ` to ${pendingSend.target}` : ""}?
              </b>
              <div className="nb-confirm-methods">
                <label>
                  <input
                    type="radio"
                    name="nb-send-method"
                    checked={pendingSend.method === "share"}
                    onChange={() => setPendingSend((prev) => (prev ? { ...prev, method: "share" } : prev))}
                  />
                  Share / Copy formatted page
                </label>
                <label>
                  <input
                    type="radio"
                    name="nb-send-method"
                    checked={pendingSend.method === "email"}
                    onChange={() => setPendingSend((prev) => (prev ? { ...prev, method: "email" } : prev))}
                  />
                  Open Email Draft
                </label>
              </div>
            </div>
            <div className="nb-confirm-actions">
              <button type="button" className="nb-save" onClick={() => void executeConfirmedSend()}>
                Confirm &amp; Send
              </button>
              <button type="button" onClick={() => setPendingSend(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Themed Notebook Stage: Welcome animated pen sheet OR spacious lined digital notebook */}
        <div className="nb2-doc-stage">
          {showWelcome ? (
            <section
              className={`nb2-welcome-sheet theme-${activeTheme} ruling-${paperRuling}`}
              aria-label="NoteBloom welcome notebook greeting"
              onClick={() => setShowWelcome(false)}
            >
              <div className="nb2-spiral-spine" aria-hidden="true">
                {Array.from({ length: 14 }).map((_, idx) => (
                  <span key={idx} className="nb2-spiral-ring" />
                ))}
              </div>
              <div className="nb2-welcome-inner">
                <div className="nb2-welcome-head" onClick={(e) => e.stopPropagation()}>
                  <span>{activeNotebook} · {selectedTheme.name}</span>
                  <div className="nb2-theme-strip" role="group" aria-label="Choose notebook theme">
                    {themes.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`nb2-theme-chip theme-chip-${t.id} ${activeTheme === t.id ? "active" : ""}`}
                        onClick={() => applyTheme(t.id)}
                        aria-pressed={activeTheme === t.id}
                        title={t.name}
                      >
                        <span className="nb2-theme-dot" aria-hidden="true" />
                        <span>{t.name.replace(" Notebook", "").replace(" Pages", "").replace(" Notes", "").replace(" Paper", "")}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="nb2-pill-btn"
                    onClick={() => setShowWelcome(false)}
                  >
                    Open Notebook
                  </button>
                </div>
                <div
                  className="nb2-welcome-writing"
                  style={{ fontFamily: activeHandFamily, color: penColor === "#1e293b" ? undefined : penColor }}
                >
                  <span>{introGreeting.slice(0, welcomeRevealed)}</span>
                  <NoteBloomStrokePen
                    inkColor={penColor}
                    isWriting={welcomeRevealed < introGreeting.length}
                    activeChar={introGreeting[Math.max(0, welcomeRevealed - 1)] || introGreeting[0] || "o"}
                  />
                </div>
              </div>
            </section>
          ) : (
            <article
              className={`nb2-doc phase-${coverPhase} nb-size-${activeNotebookSize} theme-${visiblePage.theme} ruling-${paperRuling} layout-${layoutMode} font-size-${fontSize}`}
            >
              <div className="nb2-spiral-spine" aria-hidden="true">
                {Array.from({ length: 18 }).map((_, idx) => (
                  <span key={idx} className="nb2-spiral-ring" />
                ))}
              </div>

              {/* Meta & drawing mode controls ALWAYS sit above the drawing canvas layer */}
              <div className="nb2-doc-meta-bar">
                <div className="nb2-doc-meta">
                  <span>{coverSubject.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {visiblePage.content.trim() ? visiblePage.content.trim().split(/\s+/).length : 0} words
                  </span>
                  <span aria-hidden="true">·</span>
                  <div className="nb2-theme-strip" role="group" aria-label="Notebook theme">
                    {themes.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`nb2-theme-chip theme-chip-${t.id} ${activeTheme === t.id ? "active" : ""}`}
                        onClick={() => applyTheme(t.id)}
                        aria-pressed={activeTheme === t.id}
                        title={t.name}
                      >
                        <span className="nb2-theme-dot" aria-hidden="true" />
                        <span>{t.name.replace(" Notebook", "").replace(" Pages", "").replace(" Notes", "").replace(" Paper", "")}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="nb2-doc-controls">
                  {drawTool !== "text" && (
                    <>
                      <button
                        type="button"
                        className="nb2-pill-btn"
                        disabled={!hasInkStrokes}
                        onClick={() => setInkUndoSignal((c) => c + 1)}
                      >
                        Undo ink
                      </button>
                      <button
                        type="button"
                        className="nb2-pill-btn"
                        disabled={!hasInkStrokes}
                        onClick={() => setInkClearSignal((c) => c + 1)}
                      >
                        Clear ink
                      </button>
                      <button
                        type="button"
                        className="nb2-pill-btn nb2-pill-done"
                        onClick={() => setDrawTool("text")}
                      >
                        Done Drawing
                      </button>
                    </>
                  )}
                  <div className="nb2-mode-segmented" role="group" aria-label="Editing mode">
                    {(
                      [
                        { id: "text", label: "Write" },
                        { id: "pen", label: "Draw" },
                        { id: "highlighter", label: "Highlight" },
                        { id: "eraser", label: "Erase" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={drawTool === m.id ? "active" : ""}
                        onClick={() => setDrawTool(m.id)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {hasFormattedContent && (
                    <button
                      type="button"
                      className="nb2-pill-btn"
                      onClick={() => setEditingContent((editing) => !editing)}
                    >
                      {editingContent ? "Preview" : "Edit"}
                    </button>
                  )}
                </div>
              </div>

              {/* Writing surface wraps canvas strictly below the controls bar */}
              <div className={`nb2-writing-surface ${drawTool !== "text" ? "drawing-active" : ""}`}>
                <NoteBloomInkCanvas
                  storageKey={`woicely_nb_ink_${activeNotebook}_${visiblePage.id || "draft"}`}
                  tool={drawTool}
                  inkColor={penColor}
                  strokeWidth={strokeWidth}
                  undoSignal={inkUndoSignal}
                  clearSignal={inkClearSignal}
                  onHasStrokesChange={setHasInkStrokes}
                />

                {/* Typographic Title Header + letter-stroke moving pen */}
                <div className="nb2-title-wrap">
                  <input
                    aria-label="Note title"
                    className="nb2-title-input"
                    style={{ fontFamily: activeHandFamily, color: penColor === "#1e293b" ? undefined : penColor }}
                    value={visiblePage.title}
                    onFocus={() => setActivePenZone("heading")}
                    onChange={(e) => {
                      ensureActivePageLoaded();
                      setActivePenZone("heading");
                      triggerTypingStroke(e.target.value);
                      change("title", e.target.value);
                    }}
                    placeholder="Untitled Note"
                  />
                  {activePenZone === "heading" && (
                    <NoteBloomStrokePen
                      inkColor={penColor}
                      isWriting={isActivelyAnimatingPen}
                      activeChar={activeStrokeChar}
                    />
                  )}
                </div>

                {/* Live pen shows ONLY spoken words while dictating or demo-writing */}
                {activePenZone === "body" && (revealedWritingDraft || interimVoice.trim()) && (
                  <div className="nb2-live-pen-whisper" style={{ fontFamily: activeHandFamily }}>
                    <span>{revealedWritingDraft || interimVoice.trim()}</span>
                    <NoteBloomStrokePen
                      inkColor={penColor}
                      isWriting={isActivelyAnimatingPen}
                      activeChar={activeStrokeChar}
                    />
                  </div>
                )}

                {activePenZone === "body" && !revealedWritingDraft && !interimVoice.trim() && (
                  <div className="nb2-pen-dock">
                    <NoteBloomStrokePen
                      inkColor={penColor}
                      isWriting={isActivelyAnimatingPen}
                      activeChar={activeStrokeChar}
                    />
                  </div>
                )}

                {findQuery.trim() && (
                  <div className="nb-find-match-banner nb2-inline-banner">
                    <span>
                      Matches for &quot;{findQuery}&quot;:{" "}
                      <strong>
                        {visiblePage.content.toLowerCase().split(findQuery.trim().toLowerCase()).length - 1}
                      </strong>
                    </span>
                    <button type="button" onClick={() => setFindQuery("")}>
                      Close
                    </button>
                  </div>
                )}

                {embeddedImages.length > 0 && (
                  <div className="nb-embedded-images">
                    {embeddedImages.map((img) => (
                      <figure key={img.id} className="nb-embedded-image-card">
                        <img src={img.dataUrl} alt={img.name} />
                        <figcaption>
                          <span>{img.name}</span>
                          <button
                            type="button"
                            onClick={() => setEmbeddedImages((prev) => prev.filter((item) => item.id !== img.id))}
                          >
                            Remove
                          </button>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}

                {editingContent || !hasFormattedContent ? (
                  <textarea
                    ref={editor}
                    aria-label="Editable note content"
                    className={`nb2-body-editor hand-${visiblePage.handwriting}`}
                    style={{
                      fontFamily: visiblePage.handwriting === "rounded" ? "var(--font-body)" : activeHandFamily,
                      color: penColor === "#1e293b" ? undefined : penColor,
                      textAlign,
                    }}
                    value={visiblePage.content}
                    onFocus={() => setActivePenZone("body")}
                    onChange={(e) => {
                      ensureActivePageLoaded();
                      setActivePenZone("body");
                      triggerTypingStroke(e.target.value);
                      change("content", e.target.value);
                    }}
                    placeholder=""
                  />
                ) : (
                  <div className="nb2-formatted-body" style={{ textAlign }}>
                    <FormattedNote
                      content={visiblePage.content}
                      fontFamily={visiblePage.handwriting === "rounded" ? "var(--font-body)" : activeHandFamily}
                      inkColor={penColor === "#1e293b" ? "var(--text)" : penColor}
                      onToggleChecklistLine={toggleChecklistLine}
                    />
                  </div>
                )}

                {visiblePage.diagrams.length > 0 && (
                  <section className="nb2-diagrams" aria-label="Concept diagrams">
                    <div className="nb2-diagrams-head">
                      <h3>Visual Diagrams</h3>
                      <span>{visiblePage.diagrams.length}</span>
                    </div>
                    <div className="nb-diagrams-grid">
                      {visiblePage.diagrams.map((diagram, index) => (
                        <DiagramView
                          key={`${diagram.kind}-${index}`}
                          {...diagram}
                          onRemove={() =>
                            change(
                              "diagrams",
                              visiblePage.diagrams.filter((_, i) => i !== index),
                            )
                          }
                        />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </article>
          )}
        </div>

        {/* Voice Commands & Dictation Reference Modal */}
        {commandsInfoOpen && (
          <div
            className="nb2-info-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="NoteBloom Voice Commands"
            onClick={() => setCommandsInfoOpen(false)}
          >
            <div className="nb2-info-modal" onClick={(e) => e.stopPropagation()}>
              <div className="nb2-info-head">
                <div>
                  <h3>Voice Dictation &amp; Commands</h3>
                  <p>Speak continuously as you would with a keyboard mic.</p>
                </div>
                <button
                  type="button"
                  className="nb2-btn"
                  onClick={() => setCommandsInfoOpen(false)}
                  aria-label="Close commands info"
                >
                  Close
                </button>
              </div>

              <div className="nb2-info-grid">
                <section>
                  <h4>Punctuation &amp; Lines</h4>
                  <ul>
                    <li><code>&quot;comma&quot;</code> adds <strong>,</strong></li>
                    <li><code>&quot;period&quot;</code> or <code>&quot;full stop&quot;</code> adds <strong>.</strong></li>
                    <li><code>&quot;exclamation mark&quot;</code> / <code>&quot;exclamation&quot;</code> adds <strong>!</strong></li>
                    <li><code>&quot;question mark&quot;</code> adds <strong>?</strong></li>
                    <li><code>&quot;colon&quot;</code> / <code>&quot;semicolon&quot;</code> adds <strong>:</strong> / <strong>;</strong></li>
                    <li><code>&quot;open quote&quot;</code> / <code>&quot;close quote&quot;</code> / <code>&quot;dash&quot;</code></li>
                    <li><code>&quot;new line&quot;</code> / <code>&quot;new paragraph&quot;</code> / <code>&quot;bullet point&quot;</code></li>
                  </ul>
                </section>

                <section>
                  <h4>Editing While Dictating</h4>
                  <ul>
                    <li><code>&quot;delete&quot;</code> / <code>&quot;delete last word&quot;</code> / <code>&quot;undo&quot;</code></li>
                    <li><code>&quot;delete last sentence&quot;</code></li>
                    <li><code>&quot;delete line&quot;</code> / <code>&quot;erase these lines&quot;</code> / <code>&quot;erase the word heart&quot;</code></li>
                    <li><code>&quot;highlight the word heart&quot;</code></li>
                    <li><code>&quot;clear page&quot;</code> / <code>&quot;clear all&quot;</code></li>
                    <li><code>&quot;set title Biology Notes&quot;</code></li>
                  </ul>
                </section>

                <section>
                  <h4>Folders &amp; Pages</h4>
                  <ul>
                    <li><code>&quot;create folder Chemistry&quot;</code> / <code>&quot;create notebook Biology&quot;</code></li>
                    <li><code>&quot;open Biology notebook&quot;</code></li>
                    <li><code>&quot;rename folder Physics&quot;</code></li>
                    <li><code>&quot;new page&quot;</code> / <code>&quot;new note&quot;</code></li>
                    <li><code>&quot;next page&quot;</code> / <code>&quot;previous page&quot;</code> / <code>&quot;page 2&quot;</code></li>
                  </ul>
                </section>

                <section>
                  <h4>Style, AI &amp; Export</h4>
                  <ul>
                    <li><code>&quot;lavender theme&quot;</code> / <code>&quot;sage theme&quot;</code> / <code>&quot;floral theme&quot;</code></li>
                    <li><code>&quot;switch pen to blue&quot;</code> / <code>&quot;change the writing to rounded&quot;</code></li>
                    <li><code>&quot;add diagram for photosynthesis&quot;</code> / <code>&quot;make diagrams from keywords in my notes&quot;</code></li>
                    <li><code>&quot;organise my notes&quot;</code> / <code>&quot;summarise notes&quot;</code></li>
                    <li><code>&quot;save note&quot;</code> / <code>&quot;download pdf&quot;</code> / <code>&quot;stop listening&quot;</code></li>
                  </ul>
                </section>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
