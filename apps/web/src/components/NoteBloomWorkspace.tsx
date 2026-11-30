import { useEffect, useId, useMemo, useRef, useState } from "react";
import { API_BASE_URL, getToken } from "../lib/auth";

type Theme = "floral" | "hearts" | "lavender" | "sage" | "classic";
type Hand = "cursive" | "clean" | "casual" | "rounded" | "script";
type DiagramNode = { id: string; label: string; x: number; y: number };
type DiagramEdge = { from: string; to: string; label?: string | null };
type Diagram = { kind: string; label: string; steps?: string[]; nodes?: DiagramNode[]; edges?: DiagramEdge[] };
type Note = { id: number; title: string; content: string; transcript: string; theme: Theme; handwriting: Hand; diagrams: Diagram[]; updated_at: string };
const themes: { id: Theme; name: string; mark: string }[] = [{ id: "floral", name: "Floral Notebook", mark: "✿" }, { id: "hearts", name: "Little Hearts", mark: "♡" }, { id: "lavender", name: "Lavender Pages", mark: "✧" }, { id: "sage", name: "Sage Notes", mark: "❧" }, { id: "classic", name: "Classic Paper", mark: "⌁" }];
const hands: { id: Hand; name: string; family: string }[] = [{ id: "cursive", name: "Soft Cursive", family: "Caveat, cursive" }, { id: "clean", name: "Clean Notes", family: "Patrick Hand, cursive" }, { id: "casual", name: "Casual Notes", family: "Kalam, cursive" }, { id: "rounded", name: "Rounded", family: "Nunito, sans-serif" }, { id: "script", name: "Classic Script", family: "'Playfair Display', cursive" }];
const concepts = [{ id: "transformer", label: "Transformer" }, { id: "binary_search", label: "Binary Search" }, { id: "heart", label: "Human Heart" }, { id: "photosynthesis", label: "Photosynthesis" }, { id: "stack_queue", label: "Stack and Queue" }, { id: "osi_model", label: "OSI Model" }];

const conceptTerms: Record<string, string[]> = {
  transformer: ["transformer", "primary winding", "secondary winding"],
  binary_search: ["binary search", "sorted array"],
  heart: ["heart", "cardiac", "atrium", "ventricle", "aorta", "vena cava"],
  photosynthesis: ["photosynthesis", "chlorophyll"],
  stack_queue: ["stack", "queue", "lifo", "fifo"],
  osi_model: ["osi model", "transport layer", "data link layer"],
};

function findConcept(text: string) {
  const source = text.toLocaleLowerCase();
  return concepts.find((concept) => (conceptTerms[concept.id] ?? [concept.label.toLowerCase()]).some((term) => source.includes(term)));
}

function diagramForNote(text: string, title: string): Diagram | null {
  const source = text.trim();
  if (!source) return null;
  const match = findConcept(`${title} ${source}`);
  if (match) return { kind: match.id, label: match.label };
  const steps = source.split(/(?<=[.!?])\s+|\n+|\s+(?:and|but|which|then|also)\s+|,\s*/i).map((item) => item.trim()).filter((item) => item.length > 5).slice(0, 6);
  return { kind: "general", label: `${title || "Note"} · key ideas`, steps: steps.length > 1 ? steps : [title || "Main idea", (steps[0] || source).slice(0, 120)] };
}

async function api(path: string, init: RequestInit = {}) {
  const token = getToken();
  const response = await fetch(`${API_BASE_URL}/agents/notebloom${path}`, { ...init, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } });
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.detail || `Request failed (${response.status})`); }
  return response.status === 204 ? null : response.json();
}

function DiagramView({ kind, label, steps, nodes, edges, onRemove }: { kind: string; label: string; steps?: string[]; nodes?: DiagramNode[]; edges?: DiagramEdge[]; onRemove: () => void }) {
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
      if (row && `${row} ${word}`.length > 18) { rows.push(row); row = word; }
      else row = row ? `${row} ${word}` : word;
    }
    if (row) rows.push(row);
    return rows.slice(0, 3);
  };
  return <figure className="nb-diagram"><button aria-label={`Remove ${label} diagram`} onClick={onRemove}>×</button><figcaption>{label}</figcaption><svg viewBox={graph ? "0 0 680 420" : kind === "heart" ? "0 0 680 390" : `0 0 520 ${Math.max(130, visualSteps.length * 42 + 25)}`} role="img" aria-label={`${label} educational diagram`}>
    <defs><marker id={markerId} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path className="nb-diagram-arrow" d="M0,0 L0,6 L7,3 z" /></marker></defs>
    {graph ? <>
      {(edges ?? []).map((edge, index) => {
        const source = nodes.find((node) => node.id === edge.from);
        const target = nodes.find((node) => node.id === edge.to);
        if (!source || !target) return null;
        const a = nodeCenter(source); const b = nodeCenter(target);
        const dx = b.x - a.x; const dy = b.y - a.y; const length = Math.max(1, Math.hypot(dx, dy));
        const ux = dx / length; const uy = dy / length;
        return <g key={`${edge.from}-${edge.to}-${index}`}><line className="nb-diagram-edge" x1={a.x + ux * 62} y1={a.y + uy * 28} x2={b.x - ux * 66} y2={b.y - uy * 30} markerEnd={`url(#${markerId})`} />{edge.label && <text className="nb-diagram-edge-label" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 5} textAnchor="middle">{edge.label}</text>}</g>;
      })}
      {nodes.map((node) => { const center = nodeCenter(node); const rows = wrapLabel(node.label); return <g key={node.id}><rect className="nb-diagram-node" x={center.x - 62} y={center.y - 27} width="124" height="54" rx="12" /><text className="nb-diagram-node-label" x={center.x} y={center.y - ((rows.length - 1) * 7)} textAnchor="middle">{rows.map((row, index) => <tspan key={index} x={center.x} dy={index === 0 ? 0 : 15}>{row}</tspan>)}</text></g>; })}
    </> : kind === "heart" ? <g className="nb-heart-diagram">
      <text className="nb-heart-caption" x="340" y="22" textAnchor="middle">Blood flow through the four chambers</text>
      <path className="nb-heart-vessel oxygen-poor" d="M219 35v92m0 105v81" />
      <path className="nb-heart-vessel oxygen-rich" d="M444 184h78m-78 32h78" />
      <path className="nb-heart-vessel oxygen-rich" d="M353 132V73c0-22 18-38 40-38s40 16 40 38v108" />
      <path className="nb-heart-outline" d="M330 342c-23-17-173-118-173-205 0-49 36-78 79-78 39 0 67 23 94 58 27-35 55-58 94-58 43 0 79 29 79 78 0 87-150 188-173 205Z" />
      <path className="nb-heart-septum" d="M330 125v191" />
      <rect className="nb-heart-chamber oxygen-poor" x="208" y="145" width="104" height="66" rx="26" />
      <rect className="nb-heart-chamber oxygen-poor" x="208" y="230" width="104" height="77" rx="28" />
      <rect className="nb-heart-chamber oxygen-rich" x="348" y="145" width="104" height="66" rx="26" />
      <rect className="nb-heart-chamber oxygen-rich" x="348" y="230" width="104" height="77" rx="28" />
      <text className="nb-heart-label" x="260" y="174" textAnchor="middle"><tspan x="260">Right</tspan><tspan x="260" dy="16">atrium</tspan></text>
      <text className="nb-heart-label" x="260" y="262" textAnchor="middle"><tspan x="260">Right</tspan><tspan x="260" dy="16">ventricle</tspan></text>
      <text className="nb-heart-label" x="400" y="174" textAnchor="middle"><tspan x="400">Left</tspan><tspan x="400" dy="16">atrium</tspan></text>
      <text className="nb-heart-label" x="400" y="262" textAnchor="middle"><tspan x="400">Left</tspan><tspan x="400" dy="16">ventricle</tspan></text>
      <path className="nb-heart-flow oxygen-poor-flow" d="M260 211v18m52 18h29m-29 18h29" markerEnd={`url(#${markerId})`} />
      <path className="nb-heart-flow oxygen-rich-flow" d="M400 211v18m-52 18h-29m29 18h-29" markerEnd={`url(#${markerId})`} />
      <text className="nb-heart-vessel-label" x="170" y="111" textAnchor="end">Vena cava</text>
      <text className="nb-heart-vessel-label" x="528" y="174">To lungs</text>
      <text className="nb-heart-vessel-label" x="480" y="56">Aorta → body</text>
      <text className="nb-heart-legend oxygen-poor-text" x="175" y="370" textAnchor="middle">Oxygen-poor blood</text>
      <text className="nb-heart-legend oxygen-rich-text" x="500" y="370" textAnchor="middle">Oxygen-rich blood</text>
    </g> : visualSteps.map((line, index) => <g key={`${line}-${index}`} transform={`translate(25 ${14 + index * 42})`}><rect x="0" y="0" width="460" height="32" rx="12" /><text x="230" y="21" textAnchor="middle">{line}</text>{index < visualSteps.length - 1 && <path d="M230 32v8" markerEnd={`url(#${markerId})`} />}</g>)}
  </svg></figure>;
}

function FormattedNote({ content }: { content: string }) {
  return <div className="nb-formatted-note">{content.split("\n").map((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={index} className="nb-note-spacer" />;
    if (trimmed.startsWith("## ")) return <h3 key={index} className="nb-note-heading">{trimmed.slice(3)}</h3>;
    if (trimmed.startsWith("# ")) return <h3 key={index} className="nb-note-heading">{trimmed.slice(2)}</h3>;
    if (trimmed.startsWith("**") && trimmed.endsWith("**")) return <h4 key={index} className="nb-note-subtitle">{trimmed.slice(2, -2)}</h4>;
    if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) return <div key={index} className="nb-note-bullet"><span aria-hidden="true">•</span><p>{trimmed.slice(2)}</p></div>;
    return <p key={index} className="nb-note-paragraph">{trimmed.replace(/\*\*(.+?)\*\*/g, "$1")}</p>;
  })}</div>;
}

export function NoteBloomWorkspace({ userName }: { userName?: string | null }) {
  const [notes, setNotes] = useState<Note[]>([]); const [note, setNote] = useState<Note | null>(null); const [search, setSearch] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [recording, setRecording] = useState(false); const [paused, setPaused] = useState(false); const [seconds, setSeconds] = useState(0); const [transcript, setTranscript] = useState(""); const [menu, setMenu] = useState("notes"); const [organizerEngine, setOrganizerEngine] = useState<"gemini" | "local" | null>(null); const [editingContent, setEditingContent] = useState(true);
  const recorder = useRef<MediaRecorder | null>(null); const stream = useRef<MediaStream | null>(null); const recognition = useRef<any>(null); const chunks = useRef<Blob[]>([]); const editor = useRef<HTMLTextAreaElement>(null);
  async function loadNotes(query = search) { const data = await api(`/notes?q=${encodeURIComponent(query)}`); setNotes(data); }
  useEffect(() => { void loadNotes("").catch((e) => setError(e.message)); return () => { stream.current?.getTracks().forEach((track) => track.stop()); recognition.current?.stop?.(); }; }, []);
  useEffect(() => { if (!recording || paused) return; const timer = window.setInterval(() => setSeconds((n) => n + 1), 1000); return () => window.clearInterval(timer); }, [recording, paused]);
  const selectedTheme = useMemo(() => themes.find((item) => item.id === note?.theme), [note?.theme]);
  function newNote() { setNote({ id: 0, title: "Untitled note", content: "", transcript: "", theme: "floral", handwriting: "clean", diagrams: [], updated_at: new Date().toISOString() }); setTranscript(""); setEditingContent(true); }
  function change<K extends keyof Note>(key: K, value: Note[K]) { setNote((n) => n ? { ...n, [key]: value } : n); }
  async function save() { if (!note) return; setBusy(true); setError(""); try { const saved = await api(note.id ? `/notes/${note.id}` : "/notes", { method: note.id ? "PUT" : "POST", body: JSON.stringify({ ...note, transcript }) }); setNote(saved); setTranscript(saved.transcript); await loadNotes(); } catch (e) { setError(e instanceof Error ? e.message : "Could not save note"); } finally { setBusy(false); } }
  async function organise(mode: "organise" | "summary" | "key_points" = "organise") { if (!transcript.trim() && !note?.content.trim()) { setError("Add or record some text before organising."); return; } setBusy(true); setError(""); try { const sourceText = mode === "summary" && note?.content.trim() ? note.content : transcript || note?.content || ""; const result = await api("/organise", { method: "POST", body: JSON.stringify({ text: sourceText, mode }) }); setOrganizerEngine(result.engine === "gemini" ? "gemini" : "local"); const modelConcept = mode === "organise" && Array.isArray(result.concepts) ? result.concepts.find((c: { kind: string }) => concepts.some((known) => known.id === c.kind)) : undefined; const detected = modelConcept ?? (mode === "organise" ? findConcept(sourceText) : undefined); const extracted = Array.isArray(result.key_points) ? result.key_points.filter((point: unknown): point is string => typeof point === "string" && point.trim().length > 0).slice(0, 6) : []; const rawSteps = sourceText.split(/(?<=[.!?])\s+|\n+|\s+(?:and|but|which|then|also)\s+|,\s*/i).map((line) => line.trim()).filter((line) => line.length > 5).slice(0, 6); const conceptLabel = detected ? (concepts.find((item) => item.id === detected.kind)?.label ?? "Diagram") : ""; const generalSteps = extracted.length >= 2 ? extracted : rawSteps.length >= 2 ? rawSteps : [result.title || "Main idea", (extracted[0] || rawSteps[0] || sourceText).slice(0, 120)]; const aiDiagram = mode === "organise" && Array.isArray(result.diagrams) ? result.diagrams.find((diagram: Diagram) => Array.isArray(diagram.nodes) && diagram.nodes.length > 1 && Array.isArray(diagram.edges)) : undefined; const newDiagram: Diagram | null = mode !== "organise" ? null : aiDiagram ?? (detected ? { kind: detected.kind, label: conceptLabel } : { kind: "general", label: `${result.title || "Note"} · key ideas`, steps: generalSteps }); setNote((n) => { const base = n ?? { id: 0, title: result.title || "Untitled note", content: "", transcript: "", theme: "floral" as Theme, handwriting: "clean" as Hand, diagrams: [], updated_at: new Date().toISOString() }; const content = mode === "organise" ? result.content : `${base.content.trim()}\n\n${result.content}`; const diagrams = newDiagram && !base.diagrams.some((d) => d.kind === newDiagram.kind && d.label === newDiagram.label) ? [...base.diagrams, newDiagram] : base.diagrams; return { ...base, title: mode === "organise" ? result.title || base.title : base.title, content, transcript: transcript || base.transcript, diagrams }; }); if (mode === "organise") setEditingContent(false); setSuggested(Array.isArray(result.concepts) ? result.concepts.filter((c: { kind: string }) => concepts.some((known) => known.id === c.kind)) : detected ? [{ name: detected.label, kind: detected.id }] : []); } catch (e) { setError(e instanceof Error ? e.message : "AI organisation failed"); } finally { setBusy(false); } }
  const [suggested, setSuggested] = useState<{ name: string; kind: string }[]>([]);
  const noteSource = note ? `${note.title} ${note.content} ${note.transcript} ${transcript}` : "";
  const matchingConcept = findConcept(noteSource);
  const availableConcepts = note && matchingConcept && !note.diagrams.some((diagram) => diagram.kind === matchingConcept.id) ? [matchingConcept] : [];
  const diagramSuggestions = suggested.filter((suggestion) => !note?.diagrams.some((diagram) => diagram.kind === suggestion.kind));
  const hasFormattedContent = Boolean(note?.content.split("\n").some((line) => /^(?:#{1,2} |\*\*.+\*\*|[-•] )/.test(line.trim())));
  async function startRecording() { setError(""); try { const media = await navigator.mediaDevices.getUserMedia({ audio: true }); stream.current = media; chunks.current = []; const rec = new MediaRecorder(media); recorder.current = rec; rec.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); }; rec.onstop = () => { media.getTracks().forEach((track) => track.stop()); setTranscript((text) => text.trim()); }; rec.start(); setSeconds(0); setRecording(true); setPaused(false);
      const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (Speech) { const speech = new Speech(); recognition.current = speech; speech.continuous = true; speech.interimResults = true; speech.lang = "en-US"; speech.onresult = (event: any) => { let finalText = ""; let interim = ""; for (let i = event.resultIndex; i < event.results.length; i++) { if (event.results[i].isFinal) finalText += `${event.results[i][0].transcript} `; else interim += event.results[i][0].transcript; } if (finalText || interim) setTranscript((old) => `${old.replace(/\s*\[.*$/, "")} ${finalText}${interim ? ` [${interim}]` : ""}`.trim()); }; speech.start(); }
    } catch (e) { setError(e instanceof Error && e.name === "NotAllowedError" ? "Microphone access was denied. Allow microphone access in your browser settings." : "Could not start the microphone. Check your device and try again."); } }
  useEffect(() => {
    let cancelled = false;
    let fallback: number | undefined;
    let started = false;
    const beginListening = () => {
      if (cancelled || started) return;
      started = true;
      void startRecording();
    };
    const firstName = userName?.trim().split(/\s+/)[0];
    const greeting = firstName
      ? `Hi ${firstName}, I'm NoteBloom. What would you like to write down?`
      : "Hi, I'm NoteBloom. What would you like to write down?";
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(greeting);
      utterance.onend = beginListening;
      utterance.onerror = beginListening;
      window.speechSynthesis.speak(utterance);
      fallback = window.setTimeout(beginListening, 2200);
    } else {
      beginListening();
    }
    return () => {
      cancelled = true;
      if (fallback !== undefined) window.clearTimeout(fallback);
      window.speechSynthesis?.cancel();
    };
  }, []);
  function stopRecording() { recorder.current?.stop(); recognition.current?.stop?.(); setRecording(false); setPaused(false); }
  function togglePause() { if (paused) { recorder.current?.resume(); recognition.current?.start?.(); } else { recorder.current?.pause(); recognition.current?.stop?.(); } setPaused((p) => !p); }
  function addDiagram(kind: string, label: string) { if (note) change("diagrams", [...note.diagrams, { kind, label }]); }
  async function deleteCurrentNote() { if (!note || !window.confirm(`Delete “${note.title || "Untitled note"}”? This cannot be undone.`)) return; try { if (note.id > 0) await api(`/notes/${note.id}`, { method: "DELETE" }); setNote(null); setTranscript(""); await loadNotes(); } catch (e) { setError(e instanceof Error ? e.message : "Could not delete note"); } }
  function download(format: "txt" | "md") { if (!note) return; const text = `${note.title}\n\n${note.content}${note.diagrams.map((d) => `\n\n[Diagram: ${d.label}]`).join("")}`; const blob = new Blob([text], { type: "text/plain" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `${note.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "note"}.${format}`; link.click(); URL.revokeObjectURL(link.href); }
  async function duplicate() { if (!note) return; try { const copy = await api("/notes", { method: "POST", body: JSON.stringify({ ...note, id: undefined, title: `${note.title} (copy)` }) }); setNote(copy); await loadNotes(); } catch (e) { setError(e instanceof Error ? e.message : "Could not duplicate note"); } }
  function applyTheme(theme: Theme) { if (note) change("theme", theme); else setNote({ id: 0, title: "Untitled note", content: "", transcript: "", theme, handwriting: "clean", diagrams: [], updated_at: new Date().toISOString() }); }
  function applyHandwriting(handwriting: Hand) { if (note) change("handwriting", handwriting); else setNote({ id: 0, title: "Untitled note", content: "", transcript: "", theme: "floral", handwriting, diagrams: [], updated_at: new Date().toISOString() }); }
  return <section className="nb-shell" aria-label="NoteBloom notebook">
    <aside className="nb-sidebar"><div className="nb-brand"><span>✿</span><div><b>NoteBloom</b><small>your voice, in bloom</small></div></div><button className="nb-new" onClick={newNote}>＋ New note</button><label className="nb-search">⌕ <input value={search} placeholder="Search notes" onChange={(e) => { setSearch(e.target.value); void loadNotes(e.target.value); }} /></label><nav><button className={menu === "notes" ? "active" : ""} onClick={() => setMenu("notes")}>▤ &nbsp; My Notes <span>{notes.length}</span></button><button onClick={() => setMenu("themes")}>✿ &nbsp; Themes</button><button onClick={() => setMenu("styles")}>Aa &nbsp; Handwriting</button><button onClick={() => setMenu("settings")}>⚙ &nbsp; Settings</button></nav><div className="nb-library"><small>{menu === "notes" ? "YOUR NOTEBOOK" : menu === "styles" ? "HANDWRITING STYLES" : menu === "themes" ? "NOTEBOOK THEMES" : "SETTINGS"}</small>{menu === "notes" && notes.map((item) => <button key={item.id} className={`nb-note-link ${item.id === note?.id ? "selected" : ""}`} onClick={() => { const diagram = item.diagrams.length ? null : diagramForNote(item.content || item.transcript, item.title); setNote(diagram ? { ...item, diagrams: [diagram] } : item); setTranscript(item.transcript); setEditingContent(false); }}>{themes.find((theme) => theme.id === item.theme)?.mark} &nbsp; {item.title || "Untitled note"}<time>{new Date(item.updated_at).toLocaleDateString()}</time></button>)}{menu === "themes" && themes.map((theme) => <button key={theme.id} className={`nb-note-link ${note?.theme === theme.id ? "selected" : ""}`} onClick={() => applyTheme(theme.id)}>{theme.mark} &nbsp; {theme.name}</button>)}{menu === "styles" && hands.map((hand) => <button key={hand.id} className={`nb-note-link ${note?.handwriting === hand.id ? "selected" : ""}`} style={{ fontFamily: hand.family }} onClick={() => applyHandwriting(hand.id)}>Aa &nbsp; {hand.name}</button>)}{menu === "settings" && <p>Your notes are private to your signed-in account.</p>}</div><div className="nb-profile">✧ &nbsp; Private to your account</div></aside>
    <main className="nb-main"><header><div><small>YOUR PERSONAL NOTEBOOK</small><h1>{note?.title || "A little space for your ideas"}</h1></div><button onClick={() => void save()} disabled={!note || busy} className="nb-save">{busy ? "Working…" : "Save note"}</button></header>{error && <p role="alert" className="nb-error">{error}</p>}
      {note ? <><div className="nb-toolbar"><button onClick={() => { void navigator.clipboard?.writeText(note.content); }}>Copy</button><button onClick={() => void duplicate()}>Duplicate</button><button onClick={() => window.print()}>Print / PDF</button><button onClick={() => download("md")}>Download .md</button><button onClick={() => download("txt")}>Download .txt</button><button className="nb-delete-button" onClick={() => void deleteCurrentNote()}>Delete note</button><span>Autosave is manual · Save when ready</span></div><div className={`nb-paper theme-${note.theme}`}><div className="nb-theme-label">{selectedTheme?.mark} {selectedTheme?.name}</div><input aria-label="Note title" value={note.title} onChange={(e) => change("title", e.target.value)} />{hasFormattedContent && <button className="nb-edit-toggle" onClick={() => setEditingContent((editing) => !editing)}>{editingContent ? "Preview notes" : "Edit note"}</button>}{editingContent || !hasFormattedContent ? <textarea ref={editor} aria-label="Editable note content" className={`hand-${note.handwriting}`} style={{ fontFamily: hands.find((h) => h.id === note.handwriting)?.family }} value={note.content} onChange={(e) => change("content", e.target.value)} placeholder="Let your thoughts take shape…" /> : <FormattedNote content={note.content} />}</div>{note.diagrams.length > 0 && <section className="nb-diagrams-section"><div className="nb-diagrams-heading"><div><h3>Diagram created from this note</h3><p>Generated from the note’s concepts and key points.</p></div><span>{note.diagrams.length}</span></div><div className="nb-diagrams-grid">{note.diagrams.map((diagram, index) => <DiagramView key={`${diagram.kind}-${index}`} {...diagram} onRemove={() => change("diagrams", note.diagrams.filter((_, i) => i !== index))} />)}</div></section>}
      <section className="nb-tools"><div className="nb-card nb-record"><div className="nb-card-head"><span className="nb-icon">◉</span><div><b>Voice note</b><small>{recording ? `${paused ? "Paused" : "Recording"} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Record a thought or lecture"}</small></div><div className={recording && !paused ? "nb-wave live" : "nb-wave"}><i/><i/><i/><i/><i/><i/><i/></div></div><div className="nb-actions">{!recording ? <button onClick={() => void startRecording()}>● Start recording</button> : <><button onClick={togglePause}>{paused ? "▶ Resume" : "Ⅱ Pause"}</button><button onClick={stopRecording}>■ Stop</button></>}</div><textarea aria-label="Editable voice transcript" value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder="Your transcription appears here when supported. You can also type or edit it." /></div><div className="nb-card"><div className="nb-card-head"><span className="nb-icon">✧</span><div><b>Make notebook notes</b><small>Clean the transcript and keep every point</small></div></div><button disabled={busy} className="nb-organise" onClick={() => void organise()}>{busy ? "Organising…" : "✧ Make notebook notes"}</button><div className="nb-actions"><button disabled={busy} onClick={() => void organise("summary")}>Add summary at the end</button><button disabled={busy} onClick={() => void organise("key_points")}>Extract key points</button></div><p>First, tidy the full transcript into notes. Add a summary after the notes when you’re ready.</p>{organizerEngine && <p role="status">{organizerEngine === "local" ? "Local organizer active · no Gemini key needed" : "Gemini organizer active"}</p>}</div></section>
      <section className="nb-card nb-options"><h3>Make it yours</h3><div><label>Notebook theme<select value={note.theme} onChange={(e) => change("theme", e.target.value as Theme)}>{themes.map((item) => <option key={item.id} value={item.id}>{item.mark} {item.name}</option>)}</select></label><label>Handwriting style<select value={note.handwriting} onChange={(e) => change("handwriting", e.target.value as Hand)}>{hands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="nb-preview">{themes.map((item) => <button key={item.id} title={item.name} className={`theme-swatch theme-${item.id} ${item.id === note.theme ? "chosen" : ""}`} onClick={() => change("theme", item.id)}>{item.mark}</button>)}</div></div></section>
      {(diagramSuggestions.length > 0 || availableConcepts.length > 0) && <section className="nb-card nb-diagram-picker"><h3>Ideas for diagrams</h3><p>Choose a concept to add its editable flow diagram to this note.</p><div className="nb-concepts">{(diagramSuggestions.length ? diagramSuggestions.map((s) => ({ id: s.kind, label: s.name })) : availableConcepts).map((concept) => <button key={concept.id} onClick={() => addDiagram(concept.id, concept.label)}>＋ Add {concept.label}</button>)}</div></section>}</> : <div className="nb-welcome"><span>✿</span><h2>A notebook that listens.</h2><p>Capture a thought, tidy it with AI, and keep every little idea in one lovely place.</p><button className="nb-save" onClick={newNote}>Create your first note</button><div>{themes.map((theme) => <button key={theme.id} className={`theme-swatch theme-${theme.id}`} onClick={() => { newNote(); setTimeout(() => setNote((n) => n ? { ...n, theme: theme.id } : n), 0); }} title={theme.name}>{theme.mark}</button>)}</div></div>}
    </main></section>;
}
