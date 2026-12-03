import type { ChangeEvent } from "react";
import {
  NOTEBOOK_SIZE_OPTIONS,
  type NotebookSizeId,
} from "../lib/notebloomNotebooks";
import type { NoteBloomHand, NoteBloomTheme } from "../lib/notebloomVoiceParser";
import type { VoiceLangCode } from "../voice";
import type { NoteBloomInkTool } from "./NoteBloomInkCanvas";

export type StudioRibbonTab =
  | "none"
  | "format"
  | "insert"
  | "draw"
  | "review"
  | "view"
  | "export";

export type PaperRulingMode = "grid" | "college" | "lined" | "dotted" | "blank";
export type PageLayoutMode = "spread" | "single";
export type PageFontSizeMode = "sm" | "md" | "lg";
export type TextAlignMode = "left" | "center" | "right";
export type NoteTemplateKind = "cornell" | "lecture" | "lab" | "checklist";

export interface PageVersionSnapshot {
  id: string;
  label: string;
  timestamp: string;
  title: string;
  content: string;
}

interface RibbonProps {
  activeTab: StudioRibbonTab;
  onToggleTab: (tab: Exclude<StudioRibbonTab, "none">) => void;

  // Format
  handwriting: NoteBloomHand;
  hands: readonly { id: NoteBloomHand; name: string; family: string }[];
  onChangeHandwriting: (hand: NoteBloomHand) => void;
  fontSize: PageFontSizeMode;
  onChangeFontSize: (sz: PageFontSizeMode) => void;
  textAlign: TextAlignMode;
  onChangeTextAlign: (align: TextAlignMode) => void;
  onFormatText: (prefix: string, suffix?: string, asLine?: boolean) => void;
  onClearFormatting: () => void;

  // Insert
  onInsertBlock: (kind: "table2" | "table3" | "date" | "divider" | "checklist" | "link") => void;
  onInsertSymbol: (sym: string) => void;
  onApplyTemplate: (kind: NoteTemplateKind) => void;
  onUploadImage: (e: ChangeEvent<HTMLInputElement>) => void;
  customDiagramTopic: string;
  onChangeDiagramTopic: (val: string) => void;
  onGenerateDiagram: (topic: string) => void;
  diagramOptions: readonly { id: string; label: string }[];
  onAddDiagram: (id: string, label: string) => void;
  onDemoWrite: () => void;

  // Draw & Theme
  drawTool: NoteBloomInkTool;
  onChangeDrawTool: (tool: NoteBloomInkTool) => void;
  penColor: string;
  penPresets: readonly { color: string; label: string }[];
  onChangePenColor: (color: string) => void;
  strokeWidth: number;
  onChangeStrokeWidth: (w: number) => void;
  hasInkStrokes: boolean;
  onUndoInk: () => void;
  onClearInk: () => void;
  activeTheme: NoteBloomTheme;
  themes: readonly { id: NoteBloomTheme; name: string; mark: string }[];
  onChangeTheme: (theme: NoteBloomTheme) => void;
  paperRuling: PaperRulingMode;
  onChangePaperRuling: (ruling: PaperRulingMode) => void;

  // Review & AI
  busy: boolean;
  organizerEngine: "gemini" | "local" | null;
  onOrganise: (mode: "organise" | "summary" | "key_points") => void;
  findQuery: string;
  onChangeFindQuery: (q: string) => void;
  translateBusy: boolean;
  translatedPreview: string;
  onTranslatePage: (lang: VoiceLangCode) => void;
  wordCount: number;
  charCount: number;

  // View, College Sizing & Page History
  notebookSize: NotebookSizeId;
  onChangeNotebookSize: (sz: NotebookSizeId) => void;
  layoutMode: PageLayoutMode;
  onChangeLayoutMode: (mode: PageLayoutMode) => void;
  activeNotebook: string;
  activeNotebookPages: readonly { id: number; title: string; pageNumber: number }[];
  activeNoteId: number;
  onNewPage: () => void;
  onSelectPage: (noteId: number) => void;
  snapshots: readonly PageVersionSnapshot[];
  onRestoreSnapshot: (snap: PageVersionSnapshot) => void;
  onDuplicatePage: () => void;
  onDeletePage: () => void;
  onBackToShelf: () => void;

  // Export
  hasActiveNote: boolean;
  onSavePage: () => void;
  onDownload: (fmt: "md" | "txt") => void;
  onPrintPdf: () => void;
  onCopyText: () => void;
  onOpenShare: () => void;
}

const MATH_SYMBOLS = ["+", "-", "=", "≈", "≠", "×", "÷", "±", "√", "∑", "π", "Δ", "∞", "→", "α", "β", "θ"] as const;

const STUDIO_TABS: readonly { id: Exclude<StudioRibbonTab, "none">; label: string }[] = [
  { id: "format", label: "Format" },
  { id: "insert", label: "Insert" },
  { id: "draw", label: "Draw & Paper" },
  { id: "review", label: "Review & AI" },
  { id: "view", label: "Book & Size" },
  { id: "export", label: "Export" },
];

/**
 * NoteBloom-original warm tabbed studio ribbon combining all college note-taking tools
 * without imitating desktop grey ribbons.
 */
export function NoteBloomCollegeRibbon(props: RibbonProps) {
  const { activeTab, onToggleTab } = props;

  return (
    <div className="nb-ribbon-shell">
      <nav className="nb-ribbon-tabs" aria-label="Notebook studio tool tabs">
        {STUDIO_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`nb-ribbon-tab-btn ${activeTab === tab.id ? "active" : ""}`}
            aria-expanded={activeTab === tab.id}
            onClick={() => onToggleTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "format" && (
        <div className="nb-menu-popover">
          <div className="nb-menu-col">
            <span className="nb-drawer-label">Handwriting, Size &amp; Alignment</span>
            <div className="nb-style-inline">
              <select
                aria-label="Handwriting style"
                value={props.handwriting}
                onChange={(e) => props.onChangeHandwriting(e.target.value as NoteBloomHand)}
              >
                {props.hands.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {(["sm", "md", "lg"] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`nb-mini-pill ${props.fontSize === sz ? "selected" : ""}`}
                  onClick={() => props.onChangeFontSize(sz)}
                >
                  {sz === "sm" ? "Small" : sz === "md" ? "Medium" : "Large"}
                </button>
              ))}
              {(["left", "center", "right"] as const).map((al) => (
                <button
                  key={al}
                  type="button"
                  className={`nb-mini-pill ${props.textAlign === al ? "selected" : ""}`}
                  onClick={() => props.onChangeTextAlign(al)}
                >
                  Align {al}
                </button>
              ))}
            </div>
          </div>

          <div className="nb-menu-col">
            <span className="nb-drawer-label">Text Styling, Lists &amp; Study Tags</span>
            <div className="nb-menu-action-row">
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("**", "**")}>
                <strong>B</strong> Bold
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("*", "*")}>
                <em>I</em> Italic
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("__", "__")}>
                <span className="nb-underline">U</span> Underline
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("~~", "~~")}>
                <span className="nb-strike">Strike</span>
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("==", "==")}>
                Highlight
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("## ", "", true)}>
                Heading
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("- ", "", true)}>
                Bullets
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("1. ", "", true)}>
                Numbered
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("- [ ] ", "", true)}>
                To-Do Box
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("> ", "", true)}>
                Quote
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("[IMPORTANT] ", "", true)}>
                Tag: Important
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onFormatText("[EXAM] ", "", true)}>
                Tag: Exam Tip
              </button>
              <button type="button" className="nb-mini-pill" onClick={props.onClearFormatting}>
                Clear Format
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === "insert" && (
        <div className="nb-menu-popover">
          <div className="nb-menu-col">
            <span className="nb-drawer-label">Tables, Media &amp; College Page Templates</span>
            <div className="nb-menu-action-row">
              <button type="button" className="nb-mini-pill" onClick={() => props.onInsertBlock("table2")}>
                + 2x2 Table
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onInsertBlock("table3")}>
                + 3x3 Table
              </button>
              <label className="nb-mini-pill nb-file-pill">
                + Picture
                <input type="file" accept="image/*" onChange={props.onUploadImage} hidden />
              </label>
              <button type="button" className="nb-mini-pill" onClick={() => props.onInsertBlock("link")}>
                + Reference Link
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onInsertBlock("date")}>
                + Date &amp; Time
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onInsertBlock("divider")}>
                + Divider
              </button>
              <button type="button" className="nb-demo-btn" onClick={props.onDemoWrite}>
                Demo Write
              </button>
            </div>

            <span className="nb-drawer-label">Quick Study Templates</span>
            <div className="nb-menu-action-row">
              <button type="button" className="nb-mini-pill" onClick={() => props.onApplyTemplate("cornell")}>
                Cornell Notes
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onApplyTemplate("lecture")}>
                Lecture Sheet
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onApplyTemplate("lab")}>
                Lab Report
              </button>
              <button type="button" className="nb-mini-pill" onClick={() => props.onApplyTemplate("checklist")}>
                Revision Checklist
              </button>
            </div>
          </div>

          <div className="nb-menu-col">
            <span className="nb-drawer-label">Math Symbols &amp; Topic Diagrams</span>
            <div className="nb-symbol-grid">
              {MATH_SYMBOLS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  className="nb-symbol-btn"
                  onClick={() => props.onInsertSymbol(sym)}
                >
                  {sym}
                </button>
              ))}
            </div>
            <form
              className="nb-diagram-generator"
              onSubmit={(e) => {
                e.preventDefault();
                if (props.customDiagramTopic.trim()) {
                  props.onGenerateDiagram(props.customDiagramTopic);
                }
              }}
            >
              <input
                aria-label="Diagram topic"
                value={props.customDiagramTopic}
                onChange={(e) => props.onChangeDiagramTopic(e.target.value)}
                placeholder="Topic diagram (e.g. Water cycle, Cell, Heart)..."
              />
              <button type="submit" disabled={props.busy || !props.customDiagramTopic.trim()}>
                + Diagram
              </button>
            </form>
            {props.diagramOptions.length > 0 && (
              <div className="nb-concepts">
                {props.diagramOptions.map((concept) => (
                  <button
                    key={concept.id}
                    type="button"
                    onClick={() => props.onAddDiagram(concept.id, concept.label)}
                  >
                    + {concept.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "draw" && (
        <div className="nb-menu-popover">
          <div className="nb-menu-col">
            <span className="nb-drawer-label">Freehand Ink Pens, Highlighter &amp; Eraser</span>
            <div className="nb-menu-action-row">
              {(
                [
                  { id: "text", label: "Type Text" },
                  { id: "pen", label: "Ballpoint Pen" },
                  { id: "highlighter", label: "Highlighter" },
                  { id: "eraser", label: "Eraser" },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  className={`nb-mini-pill ${props.drawTool === mode.id ? "selected" : ""}`}
                  onClick={() => props.onChangeDrawTool(mode.id)}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <div className="nb-pen-swatches">
              {props.penPresets.map((ink) => (
                <button
                  key={ink.color}
                  type="button"
                  title={ink.label}
                  aria-label={`Use ${ink.label} pen ink`}
                  className={`nb-pen-dot ${props.penColor.toLowerCase() === ink.color.toLowerCase() ? "selected" : ""}`}
                  style={{ background: ink.color }}
                  onClick={() => props.onChangePenColor(ink.color)}
                />
              ))}
              <label className="nb-custom-ink-label" title="Choose any pen ink colour">
                <input
                  type="color"
                  value={props.penColor}
                  onChange={(e) => props.onChangePenColor(e.target.value)}
                  aria-label="Custom pen ink colour"
                />
                <span>Any ink</span>
              </label>
            </div>

            <div className="nb-menu-action-row">
              {[
                { size: 2, label: "Fine Tip" },
                { size: 3.5, label: "Medium Tip" },
                { size: 6.5, label: "Bold Marker" },
              ].map((nib) => (
                <button
                  key={nib.label}
                  type="button"
                  className={`nb-mini-pill ${props.strokeWidth === nib.size ? "selected" : ""}`}
                  onClick={() => props.onChangeStrokeWidth(nib.size)}
                >
                  {nib.label}
                </button>
              ))}
              <button
                type="button"
                className="nb-mini-pill"
                onClick={props.onUndoInk}
                disabled={!props.hasInkStrokes}
              >
                Undo Stroke
              </button>
              <button
                type="button"
                className="nb-mini-pill"
                onClick={props.onClearInk}
                disabled={!props.hasInkStrokes}
              >
                Clear Ink
              </button>
            </div>
          </div>

          <div className="nb-menu-col">
            <span className="nb-drawer-label">Notebook Colour Theme &amp; College Paper Style</span>
            <div className="nb-theme-cards-row">
              {props.themes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nb-theme-choice-pill cover-theme-${item.id} ${
                    props.activeTheme === item.id ? "selected" : ""
                  }`}
                  onClick={() => props.onChangeTheme(item.id)}
                >
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
            <div className="nb-menu-action-row">
              {(
                [
                  { id: "grid", label: "Graph Grid" },
                  { id: "college", label: "College Ruled" },
                  { id: "lined", label: "Wide Ruled" },
                  { id: "dotted", label: "Bullet Dotted" },
                  { id: "blank", label: "Plain Paper" },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`nb-mini-pill ${props.paperRuling === r.id ? "selected" : ""}`}
                  onClick={() => props.onChangePaperRuling(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "review" && (
        <div className="nb-menu-popover">
          <div className="nb-menu-col">
            <span className="nb-drawer-label">AI Organise, Summaries &amp; Word Count</span>
            <div className="nb-menu-action-row">
              <button type="button" className="nb-save" disabled={props.busy} onClick={() => props.onOrganise("organise")}>
                {props.busy ? "Working..." : "Organise Notes"}
              </button>
              <button type="button" className="nb-secondary-voice-btn" disabled={props.busy} onClick={() => props.onOrganise("summary")}>
                + Summary
              </button>
              <button type="button" className="nb-secondary-voice-btn" disabled={props.busy} onClick={() => props.onOrganise("key_points")}>
                Key Points
              </button>
            </div>
            <div className="nb-review-stats">
              <span>Words: <strong>{props.wordCount}</strong></span>
              <span>Characters: <strong>{props.charCount}</strong></span>
              {props.organizerEngine && (
                <span>Engine: <strong>{props.organizerEngine}</strong></span>
              )}
            </div>
            <div className="nb-find-bar">
              <input
                aria-label="Find word in active page"
                value={props.findQuery}
                onChange={(e) => props.onChangeFindQuery(e.target.value)}
                placeholder="Find keyword on this page..."
              />
              {props.findQuery && (
                <button type="button" className="nb-mini-pill" onClick={() => props.onChangeFindQuery("")}>
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="nb-menu-col">
            <span className="nb-drawer-label">Translate Active Note</span>
            <div className="nb-menu-action-row">
              {(
                [
                  { code: "hi", label: "Hindi" },
                  { code: "kn", label: "Kannada" },
                  { code: "mr", label: "Marathi" },
                  { code: "en", label: "English" },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  disabled={props.translateBusy}
                  className="nb-mini-pill"
                  onClick={() => props.onTranslatePage(lang.code)}
                >
                  {lang.label}
                </button>
              ))}
            </div>
            {props.translatedPreview && (
              <div className="nb-translate-preview">{props.translatedPreview}</div>
            )}
          </div>
        </div>
      )}

      {activeTab === "view" && (
        <div className="nb-menu-popover">
          <div className="nb-menu-col">
            <span className="nb-drawer-label">
              Choose Physical College Notebook Size (visually scaled for you)
            </span>
            <div className="nb-size-cards-grid">
              {NOTEBOOK_SIZE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`nb-size-card ${props.notebookSize === opt.id ? "selected" : ""}`}
                  onClick={() => props.onChangeNotebookSize(opt.id)}
                >
                  <span className="nb-size-icon-frame" aria-hidden="true">
                    <span
                      className="nb-size-mini-book"
                      style={{
                        width: `${Math.round(28 * opt.iconScale)}px`,
                        height: `${Math.round(38 * opt.iconScale)}px`,
                      }}
                    />
                  </span>
                  <span className="nb-size-copy">
                    <strong>{opt.title}</strong>
                    <small>{opt.dimensionsHint} · {opt.subtitle}</small>
                  </span>
                </button>
              ))}
            </div>

            <div className="nb-menu-action-row">
              <button
                type="button"
                className={`nb-mini-pill ${props.layoutMode === "spread" ? "selected" : ""}`}
                onClick={() => props.onChangeLayoutMode("spread")}
              >
                2-Page Open Book
              </button>
              <button
                type="button"
                className={`nb-mini-pill ${props.layoutMode === "single" ? "selected" : ""}`}
                onClick={() => props.onChangeLayoutMode("single")}
              >
                Single Upright Sheet
              </button>
              <button type="button" className="nb-mini-pill" onClick={props.onBackToShelf}>
                Back to Shelf
              </button>
            </div>
          </div>

          <div className="nb-menu-col">
            <div className="nb-menu-col-head">
              <span className="nb-drawer-label">Pages &amp; Version History ({props.activeNotebook})</span>
              <button type="button" className="nb-mini-add-btn" onClick={props.onNewPage}>
                + New Page
              </button>
            </div>
            <div className="nb-pages-drawer">
              {props.activeNotebookPages.length === 0 ? (
                <p className="nb-menu-empty">No saved pages yet — save this draft or click + New Page.</p>
              ) : (
                props.activeNotebookPages.map((pg) => (
                  <button
                    key={pg.id}
                    type="button"
                    className={`nb-saved-page-pill ${pg.id === props.activeNoteId ? "selected" : ""}`}
                    onClick={() => props.onSelectPage(pg.id)}
                  >
                    <strong>{pg.title || "Untitled"}</strong>
                    <em>#{pg.pageNumber}</em>
                  </button>
                ))
              )}
            </div>

            {props.snapshots.length > 0 && (
              <>
                <span className="nb-drawer-label">Recent Edit History</span>
                <div className="nb-pages-drawer">
                  {props.snapshots.map((snap) => (
                    <button
                      key={snap.id}
                      type="button"
                      className="nb-saved-page-pill"
                      onClick={() => props.onRestoreSnapshot(snap)}
                    >
                      <span>{snap.label}</span>
                      <em>{snap.timestamp}</em>
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="nb-menu-action-row">
              <button type="button" className="nb-secondary-voice-btn" disabled={!props.hasActiveNote} onClick={props.onDuplicatePage}>
                Duplicate Page
              </button>
              <button type="button" className="nb-secondary-voice-btn nb-delete-button" disabled={!props.hasActiveNote} onClick={props.onDeletePage}>
                Delete Page
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === "export" && (
        <div className="nb-menu-popover">
          <div className="nb-menu-action-row">
            <button
              type="button"
              className="nb-save"
              disabled={!props.hasActiveNote || props.busy}
              onClick={props.onSavePage}
            >
              {props.busy ? "Saving..." : "Save to Cloud"}
            </button>
            <button type="button" className="nb-secondary-voice-btn" disabled={!props.hasActiveNote} onClick={() => props.onDownload("md")}>
              Download .md
            </button>
            <button type="button" className="nb-secondary-voice-btn" disabled={!props.hasActiveNote} onClick={() => props.onDownload("txt")}>
              Download .txt
            </button>
            <button type="button" className="nb-secondary-voice-btn" disabled={!props.hasActiveNote} onClick={props.onPrintPdf}>
              Print / Save PDF
            </button>
            <button type="button" className="nb-secondary-voice-btn" disabled={!props.hasActiveNote} onClick={props.onCopyText}>
              Copy All Text
            </button>
            <button type="button" className="nb-secondary-voice-btn" onClick={props.onOpenShare}>
              Send / Share
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
