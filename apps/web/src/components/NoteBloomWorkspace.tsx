import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { nextGreetingSeed, pickAgentGreeting } from "../lib/agentGreetings";
import { API_BASE_URL, getToken } from "../lib/auth";
import {
  DEFAULT_NOTEBOOK_NAME,
  getNextPageNumberForNotebook,
  loadNotebookCatalog,
  saveNotebookCatalog,
  type NotebookCatalogState,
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
  startMicIntensityMeter,
} from "../voice";
import { Orb, type OrbState } from "./Orb";
import { TicksyInlineMovingPen } from "./TicksyNotepadVisuals";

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

type OpenMenu = "none" | "books" | "studio" | "file";
type CoverPhase = "front" | "opening" | "open" | "closing-to-back" | "back" | "flipping-to-front";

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
      {text.split(/(\*\*.+?\*\*|==.+?==)/g).map((part, index) => {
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
        return part;
      })}
    </>
  );
}

function FormattedNote({
  content,
  fontFamily,
  inkColor,
}: {
  content: string;
  fontFamily: string;
  inkColor: string;
}) {
  return (
    <div className="nb-formatted-note" style={{ fontFamily, color: inkColor }}>
      {content.split("\n").map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={index} className="nb-note-spacer" />;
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
              <span aria-hidden="true">•</span>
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
  const [notes, setNotes] = useState<Note[]>([]);
  const [note, setNote] = useState<Note | null>(null);
  const [catalog, setCatalog] = useState<NotebookCatalogState>(() => loadNotebookCatalog(userName));
  const [newNotebookInput, setNewNotebookInput] = useState("");
  const [renameBookInput, setRenameBookInput] = useState("");
  const [draftPageNumber, setDraftPageNumber] = useState(1);
  const [customDiagramTopic, setCustomDiagramTopic] = useState("");

  // Book starts on A4 Front Cover -> opens to 1 A4 page -> double-tap closes to End Cover -> flips back to Front Cover
  const [coverPhase, setCoverPhase] = useState<CoverPhase>("front");
  const bookOpen = coverPhase === "open" || coverPhase === "opening";
  const [activePenZone, setActivePenZone] = useState<"heading" | "body">("heading");

  // Pen ink + live typewriter pen animation matching Ticksy
  const [penColor, setPenColor] = useState<string>(loadSavedPenColor);
  const [quickInput, setQuickInput] = useState("");
  const [demoWriteText, setDemoWriteText] = useState("");
  const [recentTypedText, setRecentTypedText] = useState("");
  const [revealedCount, setRevealedCount] = useState(0);

  // Clean nested dropdown menu state ("place buttons inside one another")
  const [openMenu, setOpenMenu] = useState<OpenMenu>("none");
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

  const service = getVoiceServiceForAgent("notebloom");
  const editor = useRef<HTMLTextAreaElement>(null);
  const mountedRef = useRef(true);
  const alwaysOnRef = useRef(true);
  const activeMicRef = useRef(true);
  const speakingRef = useRef(false);
  const mutedRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const stopMeterRef = useRef<(() => void) | null>(null);
  const startListeningRef = useRef<() => void>(() => {});
  const handleSpokenInputRef = useRef<(text: string) => void>(() => {});
  const flipTimerRef = useRef<number | null>(null);
  const autoFlipTimerRef = useRef<number | null>(null);

  const noteRef = useRef<Note | null>(note);
  noteRef.current = note;
  const notesRef = useRef<Note[]>(notes);
  notesRef.current = notes;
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

  useEffect(() => {
    mountedRef.current = true;
    void loadNotes().catch((e) => setError(e instanceof Error ? e.message : "Could not load notes"));
    return () => {
      mountedRef.current = false;
      alwaysOnRef.current = false;
      activeMicRef.current = false;
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
      if (autoFlipTimerRef.current !== null) window.clearTimeout(autoFlipTimerRef.current);
      if (stopMeterRef.current) stopMeterRef.current();
      service.stopListening();
      service.stopSpeaking();
    };
  }, [loadNotes, service]);

  // Group stored notes by notebook with tracked sequential page numbers
  const notebookGroups = useMemo(() => {
    const map = new Map<string, { note: Note; pageNumber: number }[]>();
    for (const nbName of catalog.notebooks) {
      map.set(nbName, []);
    }
    for (const item of notes) {
      const meta = catalog.noteMeta[String(item.id)];
      const nbName = meta?.notebook || DEFAULT_NOTEBOOK_NAME;
      if (!map.has(nbName)) map.set(nbName, []);
      map.get(nbName)!.push({
        note: item,
        pageNumber: meta?.pageNumber || map.get(nbName)!.length + 1,
      });
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.pageNumber - b.pageNumber || a.note.id - a.note.id);
    }
    return map;
  }, [catalog, notes]);

  const activeNotebook = useMemo(() => {
    if (note && note.id > 0 && catalog.noteMeta[String(note.id)]?.notebook) {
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
    if (note.id > 0 && catalog.noteMeta[String(note.id)]?.pageNumber) {
      return catalog.noteMeta[String(note.id)].pageNumber;
    }
    return draftPageNumber;
  }, [catalog.noteMeta, draftPageNumber, note]);

  const change = useCallback(<K extends keyof Note>(key: K, value: Note[K]) => {
    setNote((n) => (n ? { ...n, [key]: value } : n));
  }, []);

  const openNoteRecord = useCallback((item: Note) => {
    const diagrams = item.diagrams.length ? item.diagrams : diagramsForNote(item.content || item.transcript, item.title);
    const meta = catalogRef.current.noteMeta[String(item.id)];
    const nbName = meta?.notebook || DEFAULT_NOTEBOOK_NAME;
    setCatalog((prev) => ({
      ...prev,
      activeNotebook: prev.notebooks.includes(nbName) ? nbName : prev.activeNotebook,
      notebookThemes: {
        ...prev.notebookThemes,
        [nbName]: item.theme || prev.notebookThemes?.[nbName] || "floral",
      },
    }));
    setDraftPageNumber(meta?.pageNumber || 1);
    setNote({ ...item, handwriting: item.handwriting || "cursive", diagrams });
    setTranscript(item.transcript);
    setEditingContent(true);
    setPendingSend(null);
  }, []);

  const createBlankPage = useCallback(
    (targetNotebook = activeNotebook, pageTheme?: Theme) => {
      const nextPageNum = getNextPageNumberForNotebook(
        catalogRef.current,
        targetNotebook,
        notesRef.current.map((item) => item.id),
      );
      const resolvedTheme =
        pageTheme ??
        catalogRef.current.notebookThemes?.[targetNotebook] ??
        noteRef.current?.theme ??
        "classic";
      setCatalog((prev) => ({
        ...prev,
        notebooks: prev.notebooks.includes(targetNotebook) ? prev.notebooks : [...prev.notebooks, targetNotebook],
        activeNotebook: targetNotebook,
        notebookThemes: { ...prev.notebookThemes, [targetNotebook]: resolvedTheme },
      }));
      setDraftPageNumber(nextPageNum);
      setActivePenZone("heading");
      setNote({
        id: 0,
        title: "",
        content: "",
        transcript: "",
        theme: resolvedTheme,
        handwriting: noteRef.current?.handwriting ?? "cursive",
        diagrams: [],
        updated_at: new Date().toISOString(),
      });
      setTranscript("");
      setEditingContent(true);
      setPendingSend(null);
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

  const flipBackToFrontCover = useCallback(() => {
    if (coverPhaseRef.current === "front" || coverPhaseRef.current === "flipping-to-front") return;
    if (autoFlipTimerRef.current !== null) {
      window.clearTimeout(autoFlipTimerRef.current);
      autoFlipTimerRef.current = null;
    }
    setOpenMenu("none");
    setCoverPhase("flipping-to-front");
    if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
    flipTimerRef.current = window.setTimeout(() => {
      setCoverPhase("front");
      setStatusNote(`Showing front cover of "${activeNotebook}".`);
    }, 680);
  }, [activeNotebook]);

  const openBookWithAnimation = useCallback(() => {
    if (coverPhaseRef.current === "open" || coverPhaseRef.current === "opening") return;
    if (autoFlipTimerRef.current !== null) {
      window.clearTimeout(autoFlipTimerRef.current);
      autoFlipTimerRef.current = null;
    }
    ensureActivePageLoaded();
    setOpenMenu("none");
    setActivePenZone("heading");
    setCoverPhase("opening");
    if (!mutedRef.current) {
      playWritingScratchSound();
    }
    if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
    flipTimerRef.current = window.setTimeout(() => {
      setCoverPhase("open");
    }, 680);
  }, [ensureActivePageLoaded]);

  const closeBookToEndCover = useCallback(() => {
    if (coverPhaseRef.current !== "open") return;
    if (autoFlipTimerRef.current !== null) {
      window.clearTimeout(autoFlipTimerRef.current);
      autoFlipTimerRef.current = null;
    }
    setOpenMenu("none");
    setCoverPhase("closing-to-back");
    if (!mutedRef.current) {
      playWritingScratchSound();
    }
    if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
    flipTimerRef.current = window.setTimeout(() => {
      setCoverPhase("back");
      setStatusNote(`Closed "${activeNotebook}" — flipping back to front cover...`);
      // Automatically show the End Cover briefly, then flip smoothly back to Front Cover
      autoFlipTimerRef.current = window.setTimeout(() => {
        autoFlipTimerRef.current = null;
        flipBackToFrontCover();
      }, 650);
    }, 680);
  }, [activeNotebook, flipBackToFrontCover]);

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
        return {
          notebooks: updatedList,
          activeNotebook: nextName,
          noteMeta: updatedMeta,
          notebookThemes: updatedThemes,
        };
      });
      setRenameBookInput("");
      setStatusNote(`Renamed book to "${nextName}".`);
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
      const defaultThemeForSubject: Theme = /\bbio|botany|plant|leaf|garden/i.test(finalName)
        ? "sage"
        : /\bdiary|love|heart/i.test(finalName)
          ? "hearts"
          : catalogRef.current.notebookThemes?.[finalName] ?? "classic";
      setCatalog((prev) => ({
        ...prev,
        notebooks: prev.notebooks.includes(finalName) ? prev.notebooks : [...prev.notebooks, finalName],
        activeNotebook: finalName,
        notebookThemes: { ...prev.notebookThemes, [finalName]: defaultThemeForSubject },
      }));
      setNewNotebookInput("");
      createBlankPage(finalName, defaultThemeForSubject);
      setOpenMenu("none");
      if (autoOpen) {
        setCoverPhase("opening");
        if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
        flipTimerRef.current = window.setTimeout(() => setCoverPhase("open"), 680);
      } else {
        setCoverPhase("front");
      }
      setStatusNote(`Book "${finalName}" ready — click the cover to open.`);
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
      const targetNotebook =
        target.id > 0
          ? catalogRef.current.noteMeta[String(target.id)]?.notebook || catalogRef.current.activeNotebook
          : catalogRef.current.activeNotebook;
      const targetPage =
        target.id > 0
          ? catalogRef.current.noteMeta[String(target.id)]?.pageNumber || draftPageNumberRef.current
          : draftPageNumberRef.current;

      setBusy(true);
      setError("");
      try {
        const saved = (await api(target.id ? `/notes/${target.id}` : "/notes", {
          method: target.id ? "PUT" : "POST",
          body: JSON.stringify({
            title: target.title.trim() || "Untitled Heading",
            content: target.content,
            transcript: transcriptRef.current || target.transcript,
            theme: target.theme,
            handwriting: target.handwriting || "cursive",
            diagrams: target.diagrams,
          }),
        })) as Note;
        setCatalog((prev) => ({
          ...prev,
          notebooks: prev.notebooks.includes(targetNotebook) ? prev.notebooks : [...prev.notebooks, targetNotebook],
          activeNotebook: targetNotebook,
          notebookThemes: { ...prev.notebookThemes, [targetNotebook]: saved.theme as Theme },
          noteMeta: {
            ...prev.noteMeta,
            [String(saved.id)]: { notebook: targetNotebook, pageNumber: targetPage },
          },
        }));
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
      const cleanTopic = topic.trim() || noteRef.current?.title || "Main ideas";
      const lower = cleanTopic.toLowerCase();

      ensureActivePageLoaded();
      if (coverPhaseRef.current === "front" || coverPhaseRef.current === "back") {
        setCoverPhase("open");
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
          noteRef.current?.content || "",
          transcriptRef.current || "",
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
        const chosen =
          generated.find((item) => item.label.toLowerCase().includes(lower)) ||
          generated[0] ||
          topicDiagram(cleanTopic, contextText, Array.isArray(result.key_points) ? result.key_points : []);
        const labeledDiagram: Diagram = { ...chosen, label: chosen.label || cleanTopic };
        setNote((current) => (current ? { ...current, diagrams: [...current.diagrams, labeledDiagram] } : current));
        setCustomDiagramTopic("");
        setOpenMenu("none");
        setStatusNote(`Generated diagram for "${cleanTopic}".`);
        return cleanTopic;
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
    note?.content.split("\n").some((line) => /^(?:#{1,3} |\*\*.+\*\*|[-•] )/.test(line.trim())),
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
      setNote(null);
      setTranscript("");
      setPendingSend(null);
      await loadNotes();
      setCoverPhase("front");
      setOpenMenu("none");
      setStatusNote(`Deleted "${target.title}".`);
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

  // Live pen writing typewriter animation + paper scratch sound (matching Ticksy)
  const rawWritingTarget = demoWriteText || interimVoice.trim() || recentTypedText || quickInput.trim();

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
    const timer = window.setTimeout(() => {
      setRevealedCount((prev) => Math.min(rawWritingTarget.length, prev + 1));
      if (!mutedRef.current) {
        playWritingScratchSound();
      }
    }, 24);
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

  function appendWrittenLine(cleanLine: string) {
    if (!cleanLine.trim()) return;
    openBookWithAnimation();
    setActivePenZone("body");
    if (!noteRef.current) createBlankPage(catalogRef.current.activeNotebook);
    setRevealedCount(0);
    setRecentTypedText(cleanLine);
    window.setTimeout(() => {
      setRecentTypedText((curr) => (curr === cleanLine ? "" : curr));
    }, 2400);

    setTranscript((prev) => `${prev ? `${prev.trim()} ` : ""}${cleanLine}`.trim());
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
      const separator = base.content.trim() ? "\n" : "";
      return {
        ...base,
        content: `${base.content.trimEnd()}${separator}${cleanLine}`,
        transcript: `${base.transcript ? `${base.transcript.trim()} ` : ""}${cleanLine}`.trim(),
      };
    });
  }

  // Always-on continuous voice assistant driving the ONE NoteBloom Orb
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
    }, 140);
  }, []);

  const speakFeedback = useCallback(
    (text: string, resumeAfter = true) => {
      if (!text.trim()) return;
      setStatusNote(text);
      if (mutedRef.current || !hasUserTapped()) {
        if (resumeAfter && alwaysOnRef.current && activeMicRef.current) scheduleContinuousRestart();
        return;
      }
      stopMeter();
      speakingRef.current = true;
      setSpeaking(true);
      service.speak(
        text,
        resolveVoiceLocale("en"),
        {
          onStart: () => {
            speakingRef.current = true;
            setSpeaking(true);
          },
          onEnd: () => {
            speakingRef.current = false;
            setSpeaking(false);
            if (resumeAfter && alwaysOnRef.current && activeMicRef.current && mountedRef.current) {
              scheduleContinuousRestart();
            }
          },
          onError: () => {
            speakingRef.current = false;
            setSpeaking(false);
            if (resumeAfter && alwaysOnRef.current && activeMicRef.current && mountedRef.current) {
              scheduleContinuousRestart();
            }
          },
          onNoVoice: () => {
            speakingRef.current = false;
            setSpeaking(false);
            if (resumeAfter && alwaysOnRef.current && activeMicRef.current && mountedRef.current) {
              scheduleContinuousRestart();
            }
          },
        },
        { rate: 1.14 },
      );
    },
    [scheduleContinuousRestart, service, stopMeter],
  );

  const stopVoiceAssistant = useCallback(() => {
    alwaysOnRef.current = false;
    activeMicRef.current = false;
    speakingRef.current = false;
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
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
    alwaysOnRef.current = true;
    activeMicRef.current = true;
    setError("");
    setListening(true);

    if (!stopMeterRef.current) {
      stopMeterRef.current = startMicIntensityMeter(
        (level) => {
          if (mountedRef.current && activeMicRef.current && !speakingRef.current) {
            setVoiceLevel(level);
          }
        },
        () => {},
      );
    }

    service.startListening(resolveVoiceLocale("en"), {
      onInterim: (interim) => {
        if (!mountedRef.current) return;
        setInterimVoice(interim);
      },
      onFinal: (finalText) => {
        if (!mountedRef.current) return;
        setInterimVoice("");
        handleSpokenInputRef.current(finalText);
      },
      onError: (voiceErr) => {
        if (!mountedRef.current) return;
        setInterimVoice("");
        // Keep always-on voice running smoothly through idle pauses or transient restarts
        if (voiceErr.code === "no-speech" || voiceErr.code === "aborted") {
          if (alwaysOnRef.current && activeMicRef.current) {
            scheduleContinuousRestart();
          }
          return;
        }
        stopMeter();
        setListening(false);
        if (voiceErr.code === "not-allowed" || voiceErr.code === "unsupported") {
          alwaysOnRef.current = false;
          activeMicRef.current = false;
          setError(voiceErr.fix ? `${voiceErr.message} ${voiceErr.fix}` : voiceErr.message);
        } else if (alwaysOnRef.current && activeMicRef.current) {
          scheduleContinuousRestart();
        }
      },
      onEnd: () => {
        if (!mountedRef.current) return;
        setInterimVoice("");
        if (alwaysOnRef.current && activeMicRef.current && !speakingRef.current) {
          scheduleContinuousRestart();
        } else if (!alwaysOnRef.current) {
          setListening(false);
        }
      },
    });
  }, [scheduleContinuousRestart, service, stopMeter]);

  startListeningRef.current = startVoiceListening;

  handleSpokenInputRef.current = (rawText: string) => {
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
        setStatusNote("Live voice paused. Tap Start live voice anytime.");
        return;

      case "chat":
        speakFeedback(command.reply);
        return;

      case "open_book":
        openBookWithAnimation();
        speakFeedback(`Opened ${activeNotebook}.`);
        return;

      case "close_book":
        closeBookToEndCover();
        speakFeedback(`Closed ${activeNotebook} to end cover.`);
        return;

      case "front_cover":
        flipBackToFrontCover();
        speakFeedback(`Flipped back to ${activeNotebook} front cover.`);
        return;

      case "demo_write":
        startDemoWriting();
        speakFeedback("Writing sample line with live pen.");
        return;

      case "set_pen_color":
        updatePenColor(command.color);
        speakFeedback(`Switched pen colour to ${command.label}.`);
        return;

      case "create_notebook": {
        const created = handleCreateNotebook(command.name, false);
        speakFeedback(`Created notebook ${created}. Click cover or say open book to write.`);
        return;
      }

      case "rename_notebook": {
        const renamed = renameActiveNotebook(command.name);
        speakFeedback(`Renamed book to ${renamed}.`);
        return;
      }

      case "select_notebook": {
        const opened = selectNotebook(command.name, false);
        if (opened) {
          speakFeedback(`Selected ${opened} notebook cover.`);
        } else {
          speakFeedback(`I couldn't find a notebook named ${command.name}.`);
        }
        return;
      }

      case "new_page": {
        const num = createBlankPage(activeNotebook);
        openBookWithAnimation();
        speakFeedback(`Opened new page ${num} in ${activeNotebook}.`);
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

      case "dictate":
        appendWrittenLine(command.text);
        setStatusNote(`Wrote: "${command.text}"`);
        scheduleContinuousRestart();
    }
  };

  // Auto-greet & ensure Live Voice starts always-on cleanly
  useEffect(() => {
    let cancelled = false;
    markUserTapped();
    alwaysOnRef.current = true;
    activeMicRef.current = true;

    const firstName = userName?.trim().split(/\s+/)[0] || null;
    const greeting = pickAgentGreeting(
      "notebloom",
      firstName,
      "NoteBloom",
      "en",
      nextGreetingSeed("notebloom"),
    );

    speakFeedback(greeting, true);
    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled && alwaysOnRef.current && activeMicRef.current && !speakingRef.current) {
        startVoiceListening();
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  const firstName = userName?.trim().split(/\s+/)[0] || "there";
  const revealedWritingDraft = rawWritingTarget.slice(0, revealedCount);
  const isActivelyAnimatingPen = Boolean(
    demoWriteText ||
      recentTypedText ||
      interimVoice.trim().length > 0 ||
      (rawWritingTarget.length > 0 && revealedCount < rawWritingTarget.length),
  );

  const orbState: OrbState = speaking
    ? "speaking"
    : busy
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

  function handleQuickSubmit() {
    const trimmed = quickInput.trim();
    if (!trimmed) return;
    setQuickInput("");
    handleSpokenInputRef.current(trimmed);
  }

  function toggleMenu(menu: Exclude<OpenMenu, "none">) {
    setOpenMenu((prev) => (prev === menu ? "none" : menu));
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
      className="nb-planner"
      aria-label="NoteBloom voice notebook"
      onPointerDown={() => {
        markUserTapped();
        if (alwaysOnRef.current && !listening && !speakingRef.current) {
          startVoiceListening();
        }
      }}
    >
      {/* Top Banner — NO Orb here so only ONE Orb appears */}
      <section className="nb-embedded-hero">
        <div>
          <span className="nb-eyebrow">VOICE NOTEBOOK &amp; DIAGRAMS · LIVE MODE</span>
          <h1>NoteBloom</h1>
          <p className="nb-tagline">
            Speak naturally — open your themed spiral book, write in cursive with live pen ink, generate diagrams, and organize notebooks effortlessly.
          </p>
        </div>
      </section>

      {/* 3 Metric Cards matching Ticksy */}
      <section className="nb-stats">
        <article className="nb-stat-card">
          <span className="nb-stat-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
            </svg>
          </span>
          <div>
            <span className="nb-stat-label">NOTEBOOKS</span>
            <strong>{catalog.notebooks.length}</strong>
            <small>stored collections</small>
          </div>
        </article>

        <article className="nb-stat-card">
          <span className="nb-stat-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </span>
          <div>
            <span className="nb-stat-label">PAGES</span>
            <strong>{notes.length}</strong>
            <small>written across books</small>
          </div>
        </article>

        <article className="nb-stat-card nb-stat-accent">
          <span className="nb-stat-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <circle cx="6" cy="6" r="3" />
              <circle cx="18" cy="18" r="3" />
              <path d="M8.6 7.4 15.4 16.6" />
              <circle cx="18" cy="6" r="3" />
              <path d="M8.6 6H15" />
            </svg>
          </span>
          <div>
            <span className="nb-stat-label">DIAGRAMS</span>
            <strong>{note?.diagrams.length ?? 0}</strong>
            <small>on active page</small>
          </div>
        </article>
      </section>

      {error && (
        <div role="alert" className="nb-error">
          {error}
        </div>
      )}

      {/* Main 2-column Ticksy layout: Left Voice Panel (1 Orb) + Right Big Book */}
      <section className="nb-workspace-grid">
        <aside className="nb-voice-panel" aria-label="NoteBloom voice controls">
          <div className="nb-voice-hero">
            {/* THE ONLY ORB ON THE PAGE */}
            <Orb size="md" state={orbState} intensity={orbIntensity} />
            <div className="nb-voice-hero-copy">
              <span className="nb-live-pill">
                {isActivelyAnimatingPen
                  ? "Writing on page..."
                  : listening
                    ? "Live listening (always on)"
                    : speaking
                      ? "Speaking..."
                      : "Live voice ready"}
              </span>
              <h2>Hello, {firstName}!</h2>
              <p>Click the cover to fold it open, or speak to dictate in cursive &amp; create diagrams.</p>
            </div>
          </div>

          <div className="nb-transcript-box">
            <span>LIVE NOTEBOOK TRANSCRIPT</span>
            <p>
              {interimVoice
                ? interimVoice
                : statusNote ||
                  'Try: "Open book", "Create notebook Biology", or "Add diagram for water cycle"'}
            </p>
          </div>

          <div className="nb-voice-actions">
            <button
              type="button"
              className="nb-primary-voice-btn"
              onClick={() => {
                markUserTapped();
                if (listening) stopVoiceAssistant();
                else startVoiceListening();
              }}
            >
              {listening ? "Pause live voice" : "Start live voice"}
            </button>
            <button
              type="button"
              className="nb-secondary-voice-btn"
              onClick={() => {
                const next = !muted;
                mutedRef.current = next;
                setMuted(next);
                if (next) service.stopSpeaking();
              }}
            >
              {muted ? "Sound muted" : "Mute voice & sound"}
            </button>
          </div>

          <form
            className="nb-quick-input"
            onSubmit={(e) => {
              e.preventDefault();
              handleQuickSubmit();
            }}
          >
            <input
              aria-label="Type a note or voice command"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder="Or type beside your notebook..."
            />
            <button type="submit">Add</button>
          </form>

          <p className="nb-voice-hints">
            Voice commands: &quot;Open book&quot;, &quot;Create notebook Biology&quot;, &quot;Change pen colour to purple&quot;, &quot;Add diagram for water cycle&quot;, &quot;Send note&quot;, &quot;Take me to Woicely&quot;.
          </p>
        </aside>

        {/* RIGHT COLUMN: ULTRA-CLEAN 4-BUTTON BAR + A4 BOOK STAGE */}
        <section className="nb-board">
          <div className="nb-board-top">
            <div>
              <span className="nb-eyebrow">SPIRAL VOICE NOTEBOOK</span>
              <form
                className="nb-book-title-editor"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (renameBookInput.trim()) renameActiveNotebook(renameBookInput);
                }}
              >
                <input
                  aria-label="Active book name"
                  value={renameBookInput || activeNotebook}
                  onFocus={() => {
                    if (!renameBookInput) setRenameBookInput(activeNotebook);
                  }}
                  onChange={(e) => setRenameBookInput(e.target.value)}
                  onBlur={() => {
                    if (renameBookInput.trim() && renameBookInput.trim() !== activeNotebook) {
                      renameActiveNotebook(renameBookInput);
                    } else {
                      setRenameBookInput("");
                    }
                  }}
                />
                {renameBookInput.trim() && renameBookInput.trim() !== activeNotebook && (
                  <button type="submit" className="nb-inline-rename-btn">
                    Save name
                  </button>
                )}
              </form>
            </div>

            {/* MAX 4 CLEAN TOP BUTTONS — all other controls organized neatly inside */}
            <div className="nb-board-pills">
              <button
                type="button"
                className={bookOpen ? "active" : ""}
                onClick={() => {
                  if (coverPhase === "open") closeBookToEndCover();
                  else if (coverPhase === "back") flipBackToFrontCover();
                  else openBookWithAnimation();
                }}
              >
                {coverPhase === "open"
                  ? "Close Book"
                  : coverPhase === "back"
                    ? "Front Cover"
                    : "Open Book"}
              </button>

              <button
                type="button"
                className={openMenu === "books" ? "active" : ""}
                aria-expanded={openMenu === "books"}
                onClick={() => toggleMenu("books")}
              >
                Books
              </button>

              <button
                type="button"
                className={openMenu === "studio" ? "active" : ""}
                aria-expanded={openMenu === "studio"}
                onClick={() => toggleMenu("studio")}
              >
                Studio
              </button>

              <button
                type="button"
                className={openMenu === "file" ? "active" : ""}
                aria-expanded={openMenu === "file"}
                onClick={() => toggleMenu("file")}
              >
                Actions
              </button>
            </div>
          </div>

          {/* 1. Nested Books & Pages Menu */}
          {openMenu === "books" && (
            <div className="nb-menu-popover">
              <div className="nb-menu-col">
                <span className="nb-drawer-label">Rename &amp; Create Books</span>
                <form
                  className="nb-create-notebook"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renameBookInput.trim()) renameActiveNotebook(renameBookInput);
                  }}
                >
                  <input
                    aria-label="Rename active book"
                    value={renameBookInput}
                    onChange={(e) => setRenameBookInput(e.target.value)}
                    placeholder={`Rename "${activeNotebook}"…`}
                  />
                  <button type="submit">Rename</button>
                </form>
                <form
                  className="nb-create-notebook"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreateNotebook(newNotebookInput, false);
                  }}
                >
                  <input
                    aria-label="Create new notebook name"
                    value={newNotebookInput}
                    onChange={(e) => setNewNotebookInput(e.target.value)}
                    placeholder="New book name (e.g. Biology, Book 1)…"
                  />
                  <button type="submit">Create</button>
                </form>
                <div className="nb-nb-pills">
                  {catalog.notebooks.map((nbName) => (
                    <button
                      key={nbName}
                      type="button"
                      className={nbName === activeNotebook ? "active" : ""}
                      onClick={() => selectNotebook(nbName, false)}
                    >
                      {nbName} ({(notebookGroups.get(nbName) ?? []).length})
                    </button>
                  ))}
                </div>
              </div>

              <div className="nb-menu-col">
                <div className="nb-menu-col-head">
                  <span className="nb-drawer-label">Pages inside {activeNotebook}</span>
                  <button
                    type="button"
                    className="nb-mini-add-btn"
                    onClick={() => {
                      const nextNum = createBlankPage(activeNotebook, activeTheme);
                      setCoverPhase("open");
                      setOpenMenu("none");
                      setStatusNote(`Opened new page ${nextNum}`);
                    }}
                  >
                    ＋ New Page
                  </button>
                </div>
                <div className="nb-pages-drawer">
                  {activeNotebookPages.length === 0 ? (
                    <p className="nb-menu-empty">No saved pages yet — click ＋ New Page or open the book.</p>
                  ) : (
                    activeNotebookPages.map(({ note: item, pageNumber }) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`nb-saved-page-pill ${item.id === note?.id ? "selected" : ""}`}
                        onClick={() => {
                          openNoteRecord(item);
                          setCoverPhase("open");
                          setOpenMenu("none");
                        }}
                      >
                        <span>{themes.find((t) => t.id === item.theme)?.mark}</span>
                        <strong>{item.title || "Untitled"}</strong>
                        <em>{pageNumber}</em>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. Nested Studio Menu (Themes, Handwriting, Pen Ink, AI Notes & Diagrams) */}
          {openMenu === "studio" && (
            <div className="nb-menu-popover">
              <div className="nb-menu-col">
                <span className="nb-drawer-label">Book Cover &amp; Page Theme</span>
                <div className="nb-preview">
                  {themes.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name}
                      className={`theme-swatch theme-${item.id} ${activeTheme === item.id ? "chosen" : ""}`}
                      onClick={() => applyTheme(item.id)}
                    >
                      {item.mark}
                    </button>
                  ))}
                </div>

                <span className="nb-drawer-label">Pen Ink Colour &amp; Handwriting</span>
                <div className="nb-pen-swatches">
                  {PEN_INK_PRESETS.map((ink) => (
                    <button
                      key={ink.color}
                      type="button"
                      title={ink.label}
                      aria-label={`Use ${ink.label} pen ink`}
                      className={`nb-pen-dot ${penColor.toLowerCase() === ink.color.toLowerCase() ? "selected" : ""}`}
                      style={{ background: ink.color }}
                      onClick={() => updatePenColor(ink.color)}
                    />
                  ))}
                  <label className="nb-custom-ink-label" title="Choose any pen ink colour">
                    <input
                      type="color"
                      value={penColor}
                      onChange={(e) => updatePenColor(e.target.value)}
                      aria-label="Custom pen ink colour"
                    />
                    <span>Any ink</span>
                  </label>
                </div>
                <div className="nb-style-inline">
                  <select
                    aria-label="Handwriting style"
                    value={note?.handwriting ?? "cursive"}
                    onChange={(e) => applyHandwriting(e.target.value as Hand)}
                  >
                    {hands.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="nb-demo-btn" onClick={startDemoWriting}>
                    Demo write
                  </button>
                </div>
              </div>

              <div className="nb-menu-col">
                <span className="nb-drawer-label">AI Organise &amp; Diagrams</span>
                <div className="nb-menu-action-row">
                  <button type="button" className="nb-save" disabled={busy} onClick={() => void organise("organise")}>
                    {busy ? "Working..." : "Make notebook notes"}
                  </button>
                  <button type="button" className="nb-secondary-voice-btn" disabled={busy} onClick={() => void organise("summary")}>
                    + Summary
                  </button>
                  <button type="button" className="nb-secondary-voice-btn" disabled={busy} onClick={() => void organise("key_points")}>
                    Key points
                  </button>
                </div>
                {organizerEngine && (
                  <small className="nb-engine-tag">
                    {organizerEngine === "local" ? "Local organizer active" : "Gemini organizer active"}
                  </small>
                )}

                <form
                  className="nb-diagram-generator"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (customDiagramTopic.trim()) {
                      void generateDiagramForTopic(customDiagramTopic);
                    }
                  }}
                >
                  <input
                    aria-label="Diagram topic"
                    value={customDiagramTopic}
                    onChange={(e) => setCustomDiagramTopic(e.target.value)}
                    placeholder="Diagram topic (e.g. Water cycle, Human heart)..."
                  />
                  <button type="submit" disabled={busy || !customDiagramTopic.trim()}>
                    + Generate
                  </button>
                </form>
                {diagramOptions.length > 0 && (
                  <div className="nb-concepts">
                    {diagramOptions.map((concept) => (
                      <button key={concept.id} type="button" onClick={() => addDiagram(concept.id, concept.label)}>
                        + {concept.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. Nested Save, Send & File Actions Menu */}
          {openMenu === "file" && (
            <div className="nb-menu-popover">
              <div className="nb-menu-action-row">
                <button
                  type="button"
                  className="nb-save"
                  disabled={!note || busy}
                  onClick={() => void save()}
                >
                  {busy ? "Saving..." : "Save page"}
                </button>
                <button
                  type="button"
                  className="nb-secondary-voice-btn"
                  onClick={() => {
                    ensureActivePageLoaded();
                    setOpenMenu("none");
                    setPendingSend({ method: "share" });
                  }}
                >
                  Send / Share
                </button>
                <button
                  type="button"
                  className="nb-secondary-voice-btn"
                  disabled={!note}
                  onClick={() => {
                    if (note) {
                      void navigator.clipboard?.writeText(`${note.title}\n\n${note.content}`);
                      setOpenMenu("none");
                      setStatusNote("Copied page to clipboard.");
                    }
                  }}
                >
                  Copy
                </button>
                <button type="button" className="nb-secondary-voice-btn" disabled={!note} onClick={() => void duplicate()}>
                  Duplicate
                </button>
                <button
                  type="button"
                  className="nb-secondary-voice-btn"
                  disabled={!note}
                  onClick={() => {
                    setOpenMenu("none");
                    window.print();
                  }}
                >
                  Print / PDF
                </button>
                <button type="button" className="nb-secondary-voice-btn" disabled={!note} onClick={() => download("md")}>
                  Download .md
                </button>
                <button type="button" className="nb-secondary-voice-btn" disabled={!note} onClick={() => download("txt")}>
                  Download .txt
                </button>
                <button
                  type="button"
                  className="nb-secondary-voice-btn nb-delete-button"
                  disabled={!note}
                  onClick={() => {
                    if (note && window.confirm(`Delete "${note.title || "Untitled note"}"?`)) {
                      void deleteCurrentNote();
                    }
                  }}
                >
                  Delete page
                </button>
              </div>
            </div>
          )}

          {pendingSend && (
            <div className="nb-confirm-send" role="region" aria-label="Confirm sending notebook page">
              <div>
                <b>
                  Send &quot;{visiblePage.title || "Untitled Heading"}&quot; ({activeNotebook} · #{currentPageNumber})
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

          {/* A4 BOOK LIFECYCLE: FRONT COVER -> 1 OPEN GRID PAGE -> DOUBLE-TAP CLOSES TO END COVER -> AUTO-FLIPS BACK TO FRONT COVER */}
          <div className={`nb-book-stage phase-${coverPhase}`}>
            {/* Single open A4 spiral grid page */}
            {(coverPhase === "opening" || coverPhase === "open" || coverPhase === "closing-to-back") && (
              <div
                className={`nb-paper nb-spiral-sheet nb-a4-sheet nb-single-page-open theme-${visiblePage.theme}`}
                onDoubleClick={(e) => {
                  if ((e.target as HTMLElement).closest("button, input, select, label")) return;
                  closeBookToEndCover();
                }}
                title="Double-tap page to close book"
              >
                <div className="nb-spiral-spine" aria-hidden="true">
                  {Array.from({ length: 22 }).map((_, idx) => (
                    <span key={idx} className="nb-spiral-ring" />
                  ))}
                </div>

                <div className="nb-paper-inner">
                  {/* Minimal calm pen strip inside sheet (full palette & themes neatly inside Studio ▾) */}
                  <div className="nb-pen-toolbar">
                    <label className="nb-custom-ink-label" title="Change pen ink colour">
                      <input
                        type="color"
                        value={penColor}
                        onChange={(e) => updatePenColor(e.target.value)}
                        aria-label="Pen ink colour"
                      />
                      <span>Pen Ink</span>
                    </label>

                    <div className="nb-pen-toolbar-right">
                      <button type="button" className="nb-demo-btn" onClick={startDemoWriting}>
                        Demo
                      </button>
                      <span className="nb-theme-badge">
                        {selectedTheme.mark} {selectedTheme.name}
                      </span>
                    </div>
                  </div>

                  {/* HEADING FIRST (Pen starts here first!) + ONLY PAGE NUMBER AT THE RIGHT CORNER */}
                  <div className="nb-title-corner-row">
                    <div className="nb-heading-with-pen">
                      <input
                        aria-label="Note heading"
                        className="nb-paper-title"
                        style={{ fontFamily: activeHandFamily, color: penColor }}
                        value={visiblePage.title}
                        onFocus={() => setActivePenZone("heading")}
                        onChange={(e) => {
                          ensureActivePageLoaded();
                          setActivePenZone("heading");
                          change("title", e.target.value);
                        }}
                        placeholder="Write page heading..."
                      />
                      {activePenZone === "heading" && (
                        <TicksyInlineMovingPen inkColor={penColor} isWriting={isActivelyAnimatingPen || listening} />
                      )}
                    </div>

                    <div className="nb-corner-page-num" title="Page number">
                      <button
                        type="button"
                        className="nb-corner-step"
                        disabled={currentIdxInNotebook <= 0}
                        onClick={() => goRelativePage(-1)}
                        aria-label="Previous page"
                      >
                        ‹
                      </button>
                      <input
                        type="number"
                        min={1}
                        aria-label="Page number"
                        value={currentPageNumber}
                        onChange={(e) => {
                          const nextNum = Math.max(1, Number(e.target.value) || 1);
                          setDraftPageNumber(nextNum);
                          if (visiblePage.id > 0) {
                            setCatalog((prev) => ({
                              ...prev,
                              noteMeta: {
                                ...prev.noteMeta,
                                [String(visiblePage.id)]: { notebook: activeNotebook, pageNumber: nextNum },
                              },
                            }));
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="nb-corner-step"
                        disabled={currentIdxInNotebook < 0 || currentIdxInNotebook >= activeNotebookPages.length - 1}
                        onClick={() => goRelativePage(1)}
                        aria-label="Next page"
                      >
                        ›
                      </button>
                    </div>
                  </div>

                  {/* Moving pen moves down here once writing body lines */}
                  {activePenZone === "body" && (isActivelyAnimatingPen || listening) && (
                    <div className="nb-active-pen-line" style={{ fontFamily: activeHandFamily, color: penColor }}>
                      <span>
                        {revealedWritingDraft ||
                          (listening
                            ? "Listening — speak and watch the pen write here..."
                            : "Ready to write...")}
                      </span>
                      <TicksyInlineMovingPen inkColor={penColor} isWriting={isActivelyAnimatingPen} />
                    </div>
                  )}

                  {hasFormattedContent && (
                    <button
                      type="button"
                      className="nb-edit-toggle"
                      onClick={() => setEditingContent((editing) => !editing)}
                    >
                      {editingContent ? "Preview formatted notes" : "Edit handwritten note"}
                    </button>
                  )}

                  {editingContent || !hasFormattedContent ? (
                    <textarea
                      ref={editor}
                      aria-label="Editable note content"
                      className={`hand-${visiblePage.handwriting}`}
                      style={{ fontFamily: activeHandFamily, color: penColor }}
                      value={visiblePage.content}
                      onFocus={() => setActivePenZone("body")}
                      onChange={(e) => {
                        ensureActivePageLoaded();
                        setActivePenZone("body");
                        change("content", e.target.value);
                      }}
                      placeholder="Speak or write your notes on this A4 grid page..."
                    />
                  ) : (
                    <FormattedNote content={visiblePage.content} fontFamily={activeHandFamily} inkColor={penColor} />
                  )}

                  <span className="nb-double-tap-hint">Double-tap page to close book</span>
                </div>
              </div>
            )}

            {/* A4 Theme-Coloured & Patterned FRONT Cover */}
            {(coverPhase === "front" || coverPhase === "opening" || coverPhase === "flipping-to-front") && (
              <button
                type="button"
                className={`nb-book-cover nb-a4-cover cover-theme-${activeTheme} phase-${coverPhase}`}
                onClick={openBookWithAnimation}
                aria-label={`Open ${activeNotebook} notebook`}
              >
                <span className="nb-cover-coils" aria-hidden="true">
                  {Array.from({ length: 18 }).map((_, idx) => (
                    <span key={idx} className="nb-cover-coil" />
                  ))}
                </span>

                <span className="nb-cover-sketch-top" aria-hidden="true" />
                <span className="nb-cover-sketch-right" aria-hidden="true" />

                <span className="nb-cover-plaque">
                  <span className="nb-cover-subject-tag">
                    {coverSubject.mark} {coverSubject.label}
                  </span>
                  <strong style={{ fontFamily: activeHandFamily }}>{activeNotebook}</strong>
                  <small>
                    {activeNotebookPages.length} {activeNotebookPages.length === 1 ? "page" : "pages"} · {selectedTheme.name}
                  </small>
                </span>

                <span className="nb-cover-open-hint">
                  Tap front cover or say &quot;Open book&quot;
                </span>
                <span className="nb-cover-pages-edge" aria-hidden="true" />
              </button>
            )}

            {/* A4 Theme-Coloured & Patterned END / BACK Cover (shown after double-tapping page to close; click flips smoothly to Front Cover) */}
            {(coverPhase === "closing-to-back" || coverPhase === "back" || coverPhase === "flipping-to-front") && (
              <button
                type="button"
                className={`nb-book-cover nb-book-back-cover nb-a4-cover cover-theme-${activeTheme} phase-${coverPhase}`}
                onClick={flipBackToFrontCover}
                aria-label={`Flip ${activeNotebook} back to front cover`}
              >
                <span className="nb-back-coils" aria-hidden="true">
                  {Array.from({ length: 18 }).map((_, idx) => (
                    <span key={idx} className="nb-back-coil" />
                  ))}
                </span>

                <span className="nb-back-emblem">
                  <span className="nb-back-mark">{coverSubject.mark}</span>
                  <strong style={{ fontFamily: activeHandFamily }}>{activeNotebook}</strong>
                  <small>End Cover · {activeNotebookPages.length} {activeNotebookPages.length === 1 ? "page" : "pages"}</small>
                </span>

                <span className="nb-cover-open-hint">
                  Click end cover to flip smoothly to Front Cover
                </span>
                <span className="nb-back-barcode" aria-hidden="true">
                  <i /><i /><i /><i /><i /><i /><i /><i /><i />
                </span>
              </button>
            )}
          </div>

          {bookOpen && visiblePage.diagrams.length > 0 && (
            <section className="nb-diagrams-section">
              <div className="nb-diagrams-heading">
                <div>
                  <h3>Topic diagrams</h3>
                  <p>Visual maps generated for this page.</p>
                </div>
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
        </section>
      </section>
    </div>
  );
}
