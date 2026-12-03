import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_FLUENCIA_LANGUAGES,
  AUTO_DETECT_CODE,
  getFluenciaLanguageName,
  searchFluenciaLanguages,
} from "../lib/fluenciaLanguages";

interface FluenciaLanguagePickerProps {
  id: string;
  value: string;
  placeholderLabel: string;
  allowDetect?: boolean;
  detectedName?: string | null;
  recentCodes: string[];
  onChange: (code: string) => void;
}

export function FluenciaLanguagePicker({
  id,
  value,
  placeholderLabel,
  allowDetect = false,
  detectedName,
  recentCodes,
  onChange,
}: FluenciaLanguagePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (evt: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    } else {
      setQuery("");
    }
  }, [open]);

  const filtered = useMemo(() => searchFluenciaLanguages(query), [query]);

  const recentItems = useMemo(() => {
    return recentCodes
      .map((code) => ALL_FLUENCIA_LANGUAGES.find((lang) => lang.code === code))
      .filter((item): item is (typeof ALL_FLUENCIA_LANGUAGES)[number] => Boolean(item))
      .slice(0, 6);
  }, [recentCodes]);

  const buttonText =
    value === AUTO_DETECT_CODE
      ? detectedName
        ? `${placeholderLabel} · ${detectedName}`
        : placeholderLabel
      : getFluenciaLanguageName(value);

  return (
    <div ref={containerRef} className="fl2-lang-picker">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`fl2-lang-btn ${open ? "open" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="fl2-lang-btn-text">{buttonText}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className="fl2-chevron" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="fl2-lang-popover" role="dialog" aria-label={placeholderLabel}>
          <div className="fl2-lang-search-wrap">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="fl2-search-ico" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${ALL_FLUENCIA_LANGUAGES.length} languages...`}
              className="fl2-lang-search"
            />
          </div>

          {allowDetect && (
            <button
              type="button"
              className={`fl2-detect-row ${value === AUTO_DETECT_CODE ? "active" : ""}`}
              onClick={() => {
                onChange(AUTO_DETECT_CODE);
                setOpen(false);
              }}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="fl2-sparkle-ico" aria-hidden="true">
                <path d="M12 2 14.4 8.6 21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2Zm7 13 1.1 2.9L23 19l-2.9 1.1L19 23l-1.1-2.9L15 19l2.9-1.1L19 15Z" />
              </svg>
              <span>Detect language</span>
              {detectedName && <small>Detected: {detectedName}</small>}
            </button>
          )}

          {!query.trim() && recentItems.length > 0 && (
            <div className="fl2-recent-strip">
              <span className="fl2-recent-label">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="fl2-history-ico" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M12 7v5l3 2" />
                </svg>
                Recent
              </span>
              <div className="fl2-recent-chips">
                {recentItems.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={`fl2-recent-chip ${value === item.code ? "active" : ""}`}
                    onClick={() => {
                      onChange(item.code);
                      setOpen(false);
                    }}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="fl2-lang-grid" role="listbox">
            {filtered.length === 0 ? (
              <p className="fl2-lang-empty">No matching language found.</p>
            ) : (
              filtered.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  role="option"
                  aria-selected={value === lang.code}
                  className={`fl2-lang-item ${value === lang.code ? "active" : ""}`}
                  onClick={() => {
                    onChange(lang.code);
                    setOpen(false);
                  }}
                >
                  <span>{lang.name}</span>
                  {value === lang.code && (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="fl2-check-ico" aria-hidden="true">
                      <path d="m5 13 4 4L19 7" />
                    </svg>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
