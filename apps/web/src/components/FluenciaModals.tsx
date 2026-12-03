import { useRef, useState } from "react";
import {
  ALL_FLUENCIA_LANGUAGES,
  getFluenciaLanguageName,
} from "../lib/fluenciaLanguages";
import { OFFLINE_PACKAGE_CATALOG } from "../lib/fluenciaOffline";
import {
  BUILTIN_STYLE_RULES,
  type FluenciaCustomizationState,
  type FormalitySetting,
  type ToneSetting,
  type WritingStyle,
} from "../lib/fluenciaTools";

export interface TranslationHistoryItem {
  id: string;
  sourceText: string;
  translatedText: string;
  sourceCode: string;
  sourceLabel: string;
  targetCode: string;
  targetLabel: string;
  pronunciation: string | null;
  engine: string;
  timestamp: string;
}

export type CaptureModalKind = "camera" | "video" | "document" | "website" | null;

interface EditingToolsPopoverProps {
  hasText: boolean;
  activeTool: string | null;
  busy: boolean;
  suggestions: string[];
  trackChangesActive: boolean;
  expertEditorActive: boolean;
  onRunAlternatives: () => void;
  onRunDeepLWrite: () => void;
  onRunRephrase: () => void;
  onRunShorten: () => void;
  onToggleTrackChanges: () => void;
  onToggleExpertEditor: () => void;
  onApplySuggestion: (text: string) => void;
  onClose: () => void;
}

export function EditingToolsPopover({
  hasText,
  activeTool,
  busy,
  suggestions,
  trackChangesActive,
  expertEditorActive,
  onRunAlternatives,
  onRunDeepLWrite,
  onRunRephrase,
  onRunShorten,
  onToggleTrackChanges,
  onToggleExpertEditor,
  onApplySuggestion,
  onClose,
}: EditingToolsPopoverProps) {
  return (
    <div className="fl2-tools-popover" role="dialog" aria-label="Editing tools">
      <div className="fl2-popover-head">
        <div>
          <h3>Editing tools</h3>
          <p>Refine wording, grammar, length, or manually review translations</p>
        </div>
        <button type="button" className="fl2-close-x" onClick={onClose} aria-label="Close editing tools">
          Close
        </button>
      </div>

      <div className="fl2-vertical-menu-list">
        <button type="button" disabled={!hasText || busy} className={activeTool === "alternatives" ? "active" : ""} onClick={onRunAlternatives} title="Suggest alternative words and phrases">
          <span className="fl2-menu-dot" aria-hidden="true" />
          <span>Alternative Suggestions</span>
        </button>
        <button type="button" disabled={!hasText || busy} className={activeTool === "write" ? "active" : ""} onClick={onRunDeepLWrite} title="Correct grammar, spelling, punctuation, and sentence structure">
          <span className="fl2-menu-dot" aria-hidden="true" />
          <span>DeepL Write</span>
        </button>
        <button type="button" disabled={!hasText || busy} className={activeTool === "rephrase" ? "active" : ""} onClick={onRunRephrase} title="Rewrite individual words or entire sentences">
          <span className="fl2-menu-dot" aria-hidden="true" />
          <span>Rephrase</span>
        </button>
        <button type="button" disabled={!hasText || busy} className={activeTool === "shorten" ? "active" : ""} onClick={onRunShorten} title="Make lengthy content crisp and concise">
          <span className="fl2-menu-dot" aria-hidden="true" />
          <span>Shorten Text</span>
        </button>
        <button type="button" disabled={!hasText} className={trackChangesActive ? "active" : ""} onClick={onToggleTrackChanges} title="Show word-by-word differences between original and edited text">
          <span className="fl2-menu-dot" aria-hidden="true" />
          <span>Track Changes</span>
        </button>
        <button type="button" disabled={!hasText} className={expertEditorActive ? "active" : ""} onClick={onToggleExpertEditor} title="Manually edit translated sections and approve changes">
          <span className="fl2-menu-dot" aria-hidden="true" />
          <span>Expert Editor</span>
        </button>
      </div>

      {suggestions.length > 0 && (
        <div className="fl2-suggestions-box">
          <span>Click any suggestion to apply it to your translation:</span>
          <div className="fl2-suggestion-chips">
            {suggestions.map((option) => (
              <button key={option} type="button" onClick={() => onApplySuggestion(option)}>
                {option}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface CustomizationPopoverProps {
  state: FluenciaCustomizationState;
  onUpdate: (next: FluenciaCustomizationState) => void;
  onUseMemoryEntry: (sourceText: string, targetText: string, sourceLang: string, targetLang: string) => void;
  onClose: () => void;
}

export function CustomizationPopover({
  state,
  onUpdate,
  onUseMemoryEntry,
  onClose,
}: CustomizationPopoverProps) {
  const [tab, setTab] = useState<
    "glossary" | "formality" | "styles" | "tone" | "rules" | "memory" | "profiles"
  >("glossary");
  const [termSrc, setTermSrc] = useState("");
  const [termTgt, setTermTgt] = useState("");
  const [newRule, setNewRule] = useState("");
  const [profileName, setProfileName] = useState("");

  function addGlossaryTerm() {
    if (!termSrc.trim() || !termTgt.trim()) return;
    onUpdate({
      ...state,
      glossary: [
        {
          id: `gl-${Date.now()}`,
          sourceTerm: termSrc.trim(),
          targetTerm: termTgt.trim(),
          enabled: true,
        },
        ...state.glossary,
      ],
    });
    setTermSrc("");
    setTermTgt("");
  }

  function toggleStyleRule(rule: string) {
    const exists = state.styleRules.includes(rule);
    onUpdate({
      ...state,
      styleRules: exists
        ? state.styleRules.filter((r) => r !== rule)
        : [...state.styleRules, rule],
    });
  }

  function addCustomRule() {
    const clean = newRule.trim();
    if (!clean || state.styleRules.includes(clean)) return;
    onUpdate({ ...state, styleRules: [...state.styleRules, clean] });
    setNewRule("");
  }

  function saveCurrentAsProfile() {
    const clean = profileName.trim();
    if (!clean) return;
    const id = `prof-${Date.now()}`;
    onUpdate({
      ...state,
      activeProfileId: id,
      profiles: [
        ...state.profiles,
        {
          id,
          name: clean,
          description: `${state.formality} formality · ${state.writingStyle} · ${state.tone}`,
          formality: state.formality,
          writingStyle: state.writingStyle,
          tone: state.tone,
          styleRules: [...state.styleRules],
        },
      ],
    });
    setProfileName("");
  }

  return (
    <div className="fl2-tools-popover fl2-custom-popover" role="dialog" aria-label="Customization tools">
      <div className="fl2-popover-head">
        <div>
          <h3>Customization tools</h3>
          <p>Glossary, Formality, Styles, Tone, Rules, Memory & Organization Profiles</p>
        </div>
        <button type="button" className="fl2-close-x" onClick={onClose} aria-label="Close customization">
          Close
        </button>
      </div>

      <div className="fl2-custom-split">
        <div className="fl2-vertical-menu-list">
          <button type="button" className={tab === "glossary" ? "active" : ""} onClick={() => setTab("glossary")}>
            <span className="fl2-menu-dot" aria-hidden="true" />
            <span>Glossary ({state.glossary.length})</span>
          </button>
          <button type="button" className={tab === "formality" ? "active" : ""} onClick={() => setTab("formality")}>
            <span className="fl2-menu-dot" aria-hidden="true" />
            <span>Formality Settings</span>
          </button>
          <button type="button" className={tab === "styles" ? "active" : ""} onClick={() => setTab("styles")}>
            <span className="fl2-menu-dot" aria-hidden="true" />
            <span>Writing Styles</span>
          </button>
          <button type="button" className={tab === "tone" ? "active" : ""} onClick={() => setTab("tone")}>
            <span className="fl2-menu-dot" aria-hidden="true" />
            <span>Tone Customization</span>
          </button>
          <button type="button" className={tab === "rules" ? "active" : ""} onClick={() => setTab("rules")}>
            <span className="fl2-menu-dot" aria-hidden="true" />
            <span>Style Rules</span>
          </button>
          <button type="button" className={tab === "memory" ? "active" : ""} onClick={() => setTab("memory")}>
            <span className="fl2-menu-dot" aria-hidden="true" />
            <span>Translation Memory ({state.translationMemory.length})</span>
          </button>
          <button type="button" className={tab === "profiles" ? "active" : ""} onClick={() => setTab("profiles")}>
            <span className="fl2-menu-dot" aria-hidden="true" />
            <span>Style Profiles</span>
          </button>
        </div>
        <div className="fl2-custom-detail-col">

      {tab === "glossary" && (
        <div className="fl2-custom-body">
          <p className="fl2-custom-hint">Define exact translations for specific or technical words.</p>
          <div className="fl2-inline-form">
            <input value={termSrc} onChange={(e) => setTermSrc(e.target.value)} placeholder="Source term (e.g. Woicely)" />
            <input value={termTgt} onChange={(e) => setTermTgt(e.target.value)} placeholder="Exact translation" />
            <button type="button" onClick={addGlossaryTerm}>Add</button>
          </div>
          {state.glossary.length === 0 ? (
            <p className="fl2-empty-mini">No glossary terms yet.</p>
          ) : (
            <ul className="fl2-mini-list">
              {state.glossary.map((item) => (
                <li key={item.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={() =>
                        onUpdate({
                          ...state,
                          glossary: state.glossary.map((g) => (g.id === item.id ? { ...g, enabled: !g.enabled } : g)),
                        })
                      }
                    />
                    <span><strong>{item.sourceTerm}</strong> -&gt; {item.targetTerm}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => onUpdate({ ...state, glossary: state.glossary.filter((g) => g.id !== item.id) })}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "formality" && (
        <div className="fl2-custom-body">
          <p className="fl2-custom-hint">Select automatic, formal, or informal phrasing.</p>
          <div className="fl2-option-pills">
            {(["auto", "formal", "informal"] as FormalitySetting[]).map((opt) => (
              <button
                key={opt}
                type="button"
                className={state.formality === opt ? "active" : ""}
                onClick={() => onUpdate({ ...state, formality: opt })}
              >
                {opt.charAt(0).toUpperCase() + opt.slice(1)}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "styles" && (
        <div className="fl2-custom-body">
          <p className="fl2-custom-hint">Choose Simple, Business, Academic, or Casual writing style.</p>
          <div className="fl2-option-pills">
            {(["standard", "simple", "business", "academic", "casual"] as WritingStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                className={state.writingStyle === style ? "active" : ""}
                onClick={() => onUpdate({ ...state, writingStyle: style })}
              >
                {style.charAt(0).toUpperCase() + style.slice(1)}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "tone" && (
        <div className="fl2-custom-body">
          <p className="fl2-custom-hint">Pick Enthusiastic, Friendly, Confident, Diplomatic, or Neutral tone.</p>
          <div className="fl2-option-pills">
            {(["neutral", "enthusiastic", "friendly", "confident", "diplomatic"] as ToneSetting[]).map((tone) => (
              <button
                key={tone}
                type="button"
                className={state.tone === tone ? "active" : ""}
                onClick={() => onUpdate({ ...state, tone })}
              >
                {tone.charAt(0).toUpperCase() + tone.slice(1)}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "rules" && (
        <div className="fl2-custom-body">
          <p className="fl2-custom-hint">Establish custom formatting and writing rules.</p>
          <ul className="fl2-mini-list">
            {[...new Set([...BUILTIN_STYLE_RULES, ...state.styleRules])].map((rule) => (
              <li key={rule}>
                <label>
                  <input
                    type="checkbox"
                    checked={state.styleRules.includes(rule)}
                    onChange={() => toggleStyleRule(rule)}
                  />
                  <span>{rule}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="fl2-inline-form">
            <input value={newRule} onChange={(e) => setNewRule(e.target.value)} placeholder="Add custom rule..." />
            <button type="button" onClick={addCustomRule}>Add Rule</button>
          </div>
        </div>
      )}

      {tab === "memory" && (
        <div className="fl2-custom-body">
          <p className="fl2-custom-hint">Previously approved translations are reused automatically for consistency.</p>
          {state.translationMemory.length === 0 ? (
            <p className="fl2-empty-mini">Approve any translation (or click Save to Memory) to build your Translation Memory.</p>
          ) : (
            <ul className="fl2-mini-list">
              {state.translationMemory.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="fl2-tm-pick"
                    onClick={() => onUseMemoryEntry(entry.sourceText, entry.targetText, entry.sourceLang, entry.targetLang)}
                  >
                    <strong>{entry.sourceText}</strong>
                    <span>{entry.targetText} ({getFluenciaLanguageName(entry.targetLang)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...state,
                        translationMemory: state.translationMemory.filter((m) => m.id !== entry.id),
                      })
                    }
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "profiles" && (
        <div className="fl2-custom-body">
          <p className="fl2-custom-hint">Switch organization or personal style profiles in one tap.</p>
          <div className="fl2-profile-grid">
            {state.profiles.map((prof) => (
              <button
                key={prof.id}
                type="button"
                className={`fl2-profile-card ${state.activeProfileId === prof.id ? "active" : ""}`}
                onClick={() =>
                  onUpdate({
                    ...state,
                    activeProfileId: prof.id,
                    formality: prof.formality,
                    writingStyle: prof.writingStyle,
                    tone: prof.tone,
                    styleRules: [...prof.styleRules],
                  })
                }
              >
                <strong>{prof.name}</strong>
                <span>{prof.description}</span>
              </button>
            ))}
          </div>
          <div className="fl2-inline-form">
            <input value={profileName} onChange={(e) => setProfileName(e.target.value)} placeholder="Save current settings as profile..." />
            <button type="button" onClick={saveCurrentAsProfile}>Save Profile</button>
          </div>
        </div>
      )}
        </div>
      </div>
    </div>
  );
}

interface DownloadPackagesModalProps {
  downloadedCodes: string[];
  simulatedOffline: boolean;
  isBrowserOnline: boolean;
  onTogglePackage: (code: string) => void;
  onDownloadAllPopular: () => void;
  onToggleSimulatedOffline: () => void;
  onClose: () => void;
}

export function DownloadPackagesModal({
  downloadedCodes,
  simulatedOffline,
  isBrowserOnline,
  onTogglePackage,
  onDownloadAllPopular,
  onToggleSimulatedOffline,
  onClose,
}: DownloadPackagesModalProps) {
  const [filter, setFilter] = useState("");
  const installedSet = new Set(downloadedCodes);
  const catalogItems = OFFLINE_PACKAGE_CATALOG.filter(
    (p) =>
      p.name.toLowerCase().includes(filter.trim().toLowerCase()) ||
      p.code.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const extraLanguages = ALL_FLUENCIA_LANGUAGES.filter(
    (l) =>
      !OFFLINE_PACKAGE_CATALOG.some((p) => p.code === l.code) &&
      (filter.trim().length > 0 || installedSet.has(l.code)) &&
      l.name.toLowerCase().includes(filter.trim().toLowerCase()),
  ).slice(0, 40);

  return (
    <div className="fl2-modal-backdrop" role="dialog" aria-modal="true" aria-label="Download offline packages">
      <div className="fl2-modal">
        <div className="fl2-modal-head">
          <div>
            <h2>Offline Language Packages</h2>
            <p>Download language packs so Fluencia translates even when Wi-Fi is off.</p>
          </div>
          <button type="button" className="fl2-close-x" onClick={onClose}>Close</button>
        </div>

        <div className="fl2-offline-banner">
          <span>
            Connection: <strong>{!isBrowserOnline || simulatedOffline ? "Offline (Wi-Fi Off mode)" : "Online"}</strong>
            {" · "}
            {downloadedCodes.length} packs ready offline
          </span>
          <div className="fl2-offline-actions">
            <button type="button" className="fl2-pill-action" onClick={onToggleSimulatedOffline}>
              {simulatedOffline ? "Switch back Online" : "Test Wi-Fi Off Mode"}
            </button>
            <button type="button" className="fl2-pill-action primary" onClick={onDownloadAllPopular}>
              Download All Starter Packs
            </button>
          </div>
        </div>

        <input
          type="search"
          className="fl2-modal-search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter languages to download for offline use..."
        />

        <div className="fl2-pack-list">
          {catalogItems.map((pack) => {
            const installed = installedSet.has(pack.code);
            return (
              <div key={pack.code} className="fl2-pack-row">
                <div>
                  <strong>{pack.name}</strong>
                  <small>{pack.sizeLabel} · {Object.keys(pack.phrases).length || "Core"} offline phrases</small>
                </div>
                <button
                  type="button"
                  disabled={pack.builtIn}
                  className={`fl2-pack-btn ${installed ? "installed" : ""}`}
                  onClick={() => onTogglePackage(pack.code)}
                >
                  {pack.builtIn ? "Built-in" : installed ? "Downloaded" : "Download"}
                </button>
              </div>
            );
          })}
          {extraLanguages.map((lang) => {
            const installed = installedSet.has(lang.code);
            return (
              <div key={lang.code} className="fl2-pack-row">
                <div>
                  <strong>{lang.name}</strong>
                  <small>Cache + Glossary + Translation Memory pack (1.4 MB)</small>
                </div>
                <button
                  type="button"
                  className={`fl2-pack-btn ${installed ? "installed" : ""}`}
                  onClick={() => onTogglePackage(lang.code)}
                >
                  {installed ? "Downloaded" : "Download"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface HistoryDrawerModalProps {
  items: TranslationHistoryItem[];
  onLoadItem: (item: TranslationHistoryItem) => void;
  onSpeakItem: (item: TranslationHistoryItem) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

export function HistoryDrawerModal({
  items,
  onLoadItem,
  onSpeakItem,
  onDeleteItem,
  onClearAll,
  onClose,
}: HistoryDrawerModalProps) {
  const [search, setSearch] = useState("");
  const visible = items.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.sourceText.toLowerCase().includes(q) ||
      item.translatedText.toLowerCase().includes(q) ||
      item.targetLabel.toLowerCase().includes(q)
    );
  });

  return (
    <div className="fl2-modal-backdrop" role="dialog" aria-modal="true" aria-label="Translation history">
      <div className="fl2-modal">
        <div className="fl2-modal-head">
          <div>
            <h2>Translation History</h2>
            <p>{items.length} saved translations on this device</p>
          </div>
          <div className="fl2-offline-actions">
            {items.length > 0 && (
              <button type="button" className="fl2-pill-action" onClick={onClearAll}>Clear all</button>
            )}
            <button type="button" className="fl2-close-x" onClick={onClose}>Close</button>
          </div>
        </div>

        <input
          type="search"
          className="fl2-modal-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search history..."
        />

        <div className="fl2-pack-list">
          {visible.length === 0 ? (
            <p className="fl2-empty-mini">No saved translations match your search yet.</p>
          ) : (
            visible.map((item) => (
              <div key={item.id} className="fl2-history-card">
                <div className="fl2-history-meta">
                  <span>{item.sourceLabel} -&gt; {item.targetLabel}</span>
                  <small>{item.timestamp}</small>
                </div>
                <p className="fl2-history-src">{item.sourceText}</p>
                <p className="fl2-history-tgt">{item.translatedText}</p>
                <div className="fl2-history-btns">
                  <button type="button" onClick={() => onLoadItem(item)}>Open in editor</button>
                  <button type="button" onClick={() => onSpeakItem(item)}>Speak</button>
                  <button type="button" onClick={() => onDeleteItem(item.id)}>Delete</button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface IntegrateAppsModalProps {
  sourceText: string;
  translatedText: string;
  sourceLabel: string;
  targetLabel: string;
  onSendToNoteBloom: () => void;
  onSendToTicksy: () => void;
  onClose: () => void;
}

export function IntegrateAppsModal({
  sourceText,
  translatedText,
  sourceLabel,
  targetLabel,
  onSendToNoteBloom,
  onSendToTicksy,
  onClose,
}: IntegrateAppsModalProps) {
  const [copiedMode, setCopiedMode] = useState<string | null>(null);

  async function copyPayload(mode: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 1600);
    } catch {
      // Ignore clipboard permission failure.
    }
  }

  function downloadFile(filename: string, content: string) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  const markdownBundle = `## ${sourceLabel} -> ${targetLabel}\n\n**Original:**\n${sourceText}\n\n**Translation:**\n${translatedText}\n`;
  const jsonBundle = JSON.stringify({ sourceLabel, targetLabel, sourceText, translatedText }, null, 2);
  const srtBundle = `1\n00:00:00,000 --> 00:00:04,500\n${translatedText || sourceText}\n`;

  return (
    <div className="fl2-modal-backdrop" role="dialog" aria-modal="true" aria-label="Integrate with apps">
      <div className="fl2-modal">
        <div className="fl2-modal-head">
          <div>
            <h2>Integrate with apps</h2>
            <p>Send translations to Woicely agents, external apps, docs, or clipboard</p>
          </div>
          <button type="button" className="fl2-close-x" onClick={onClose}>Close</button>
        </div>

        <div className="fl2-integrate-grid">
          <button type="button" className="fl2-integrate-tile" disabled={!translatedText && !sourceText} onClick={onSendToNoteBloom}>
            <strong>Send to NoteBloom</strong>
            <span>Save source & translation straight into a NoteBloom notebook page</span>
          </button>
          <button type="button" className="fl2-integrate-tile" disabled={!translatedText && !sourceText} onClick={onSendToTicksy}>
            <strong>Send to Ticksy</strong>
            <span>Create a checklist reminder from your translated text</span>
          </button>
          <button type="button" className="fl2-integrate-tile" disabled={!translatedText} onClick={() => void copyPayload("md", markdownBundle)}>
            <strong>{copiedMode === "md" ? "Copied Markdown!" : "Copy for Notion / Slack / Docs"}</strong>
            <span>Copy clean bilingual Markdown ready to paste into any app</span>
          </button>
          <button type="button" className="fl2-integrate-tile" disabled={!translatedText} onClick={() => void copyPayload("json", jsonBundle)}>
            <strong>{copiedMode === "json" ? "Copied JSON!" : "Copy JSON Webhook Payload"}</strong>
            <span>Export structured JSON for scripts, Zapier, or REST integrations</span>
          </button>
          <button type="button" className="fl2-integrate-tile" disabled={!translatedText} onClick={() => downloadFile("fluencia-subtitles.srt", srtBundle)}>
            <strong>Export Subtitles (.srt)</strong>
            <span>Download translation as video captions for Premiere, CapCut, or YouTube</span>
          </button>
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button
              type="button"
              className="fl2-integrate-tile"
              disabled={!translatedText}
              onClick={() => void navigator.share({ title: `Fluencia (${targetLabel})`, text: translatedText })}
            >
              <strong>System Share Sheet</strong>
              <span>Share directly to WhatsApp, Mail, Messages, or installed Windows apps</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface CaptureModalProps {
  kind: CaptureModalKind;
  onImportText: (text: string, sourceHint?: string) => void;
  onLiveMirrorText?: (text: string) => void;
  onFetchWebsite: (url: string) => Promise<void>;
  onClose: () => void;
}

export function CaptureInputModal({
  kind,
  onImportText,
  onLiveMirrorText,
  onFetchWebsite,
  onClose,
}: CaptureModalProps) {
  const [urlInput, setUrlInput] = useState("");
  const [manualCaptureText, setManualCaptureText] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  if (!kind) return null;

  async function startCameraPreview() {
    setStatus("Requesting camera access...");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setStatus("Camera live — tap Capture Frame to extract or read text.");
    } catch {
      setStatus("Could not access camera here. Upload an image from Gallery below.");
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  async function runImageOcrOnElement(imgSource: HTMLImageElement | HTMLVideoElement) {
    const win = window as unknown as {
      TextDetector?: new () => { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue?: string }>> };
    };
    if (win.TextDetector) {
      try {
        const detector = new win.TextDetector();
        const blocks = await detector.detect(imgSource);
        const joined = blocks.map((b) => b.rawValue ?? "").filter(Boolean).join("\n").trim();
        if (joined) {
          setManualCaptureText(joined);
          onLiveMirrorText?.(joined);
          setStatus("Text detected and mirrored into translator!");
          return;
        }
      } catch {
        // Fallback below.
      }
    }
    setStatus("Image loaded. Type or paste visible text from the image below to translate.");
  }

  function handleGalleryUpload(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreviewSrc(url);
    const img = new Image();
    img.onload = () => {
      void runImageOcrOnElement(img);
    };
    img.src = url;
  }

  function handleVideoUpload(file: File | undefined) {
    if (!file) return;
    if (/\.(srt|vtt|txt)$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result ?? "").trim();
        setManualCaptureText(text);
        onLiveMirrorText?.(text);
        setStatus(`Loaded caption file "${file.name}" into translator.`);
      };
      reader.readAsText(file);
      return;
    }
    const url = URL.createObjectURL(file);
    setVideoSrc(url);
    setStatus(`Loaded video "${file.name}". Play it with live mic active or paste transcript below.`);
  }

  function handleDocumentUpload(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? "");
      const cleaned = raw.replace(/\r\n/g, "\n").slice(0, 12000).trim();
      setManualCaptureText(cleaned);
      onLiveMirrorText?.(cleaned);
      setStatus(`Loaded document "${file.name}" (${cleaned.length} chars) into translator.`);
    };
    reader.readAsText(file);
  }

  async function handleWebsiteSubmit() {
    if (!urlInput.trim()) return;
    setBusy(true);
    setStatus("Fetching readable webpage text...");
    try {
      await onFetchWebsite(urlInput.trim());
      onClose();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not fetch website.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fl2-modal-backdrop" role="dialog" aria-modal="true" aria-label={`Import from ${kind}`}>
      <div className="fl2-modal">
        <div className="fl2-modal-head">
          <div>
            <h2>
              {kind === "camera"
                ? "Camera / Gallery"
                : kind === "video"
                  ? "Video & Captions"
                  : kind === "document"
                    ? "Document Translator"
                    : "Website Translator"}
            </h2>
            <p>
              {kind === "camera"
                ? "Capture with camera or choose an image from your gallery."
                : kind === "video"
                  ? "Load a video clip or .srt/.vtt subtitle track to translate."
                  : kind === "document"
                    ? "Upload a .txt, .md, .csv, .json, .html, or .srt document."
                    : "Enter any public webpage URL to extract and translate its text."}
            </p>
          </div>
          <button
            type="button"
            className="fl2-close-x"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            Close
          </button>
        </div>

        {kind === "camera" && (
          <div className="fl2-capture-section">
            <div className="fl2-offline-actions">
              <button type="button" className="fl2-pill-action primary" onClick={() => void startCameraPreview()}>
                Open Live Camera
              </button>
              <label className="fl2-pill-action fl2-file-label">
                Choose from Gallery
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => handleGalleryUpload(e.target.files?.[0])}
                />
              </label>
            </div>
            <video ref={videoRef} autoPlay playsInline muted className={`fl2-media-preview ${streamRef.current ? "" : "hidden"}`} />
            {previewSrc && <img src={previewSrc} alt="Uploaded preview" className="fl2-media-preview" />}
          </div>
        )}

        {kind === "video" && (
          <div className="fl2-capture-section">
            <label className="fl2-pill-action primary fl2-file-label">
              Upload Video or Subtitle (.mp4, .webm, .srt, .vtt)
              <input
                type="file"
                accept="video/*,.srt,.vtt,.txt"
                hidden
                onChange={(e) => handleVideoUpload(e.target.files?.[0])}
              />
            </label>
            {videoSrc && <video src={videoSrc} controls className="fl2-media-preview" />}
          </div>
        )}

        {kind === "document" && (
          <div className="fl2-capture-section">
            <label className="fl2-pill-action primary fl2-file-label">
              Select Document (.txt, .md, .csv, .json, .html, .srt)
              <input
                type="file"
                accept=".txt,.md,.csv,.json,.html,.srt,.vtt"
                hidden
                onChange={(e) => handleDocumentUpload(e.target.files?.[0])}
              />
            </label>
          </div>
        )}

        {kind === "website" && (
          <div className="fl2-inline-form">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/article"
            />
            <button type="button" disabled={busy || !urlInput.trim()} onClick={() => void handleWebsiteSubmit()}>
              {busy ? "Fetching..." : "Fetch & Translate"}
            </button>
          </div>
        )}

        {status && <p className="fl2-custom-hint">{status}</p>}

        {kind !== "website" && (
          <>
            <textarea
              className="fl2-capture-textarea"
              rows={5}
              value={manualCaptureText}
              onChange={(e) => {
                setManualCaptureText(e.target.value);
                onLiveMirrorText?.(e.target.value);
              }}
              placeholder="Extracted or pasted text appears live in the translator..."
            />
            <div className="fl2-offline-actions">
              <button
                type="button"
                className="fl2-pill-action primary"
                disabled={!manualCaptureText.trim()}
                onClick={() => {
                  stopCamera();
                  onImportText(manualCaptureText.trim(), kind);
                  onClose();
                }}
              >
                Load into Translator & Translate
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
