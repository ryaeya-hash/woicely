import { useCallback, useEffect, useRef } from "react";

export type NoteBloomInkTool = "text" | "pen" | "highlighter" | "eraser";

interface NoteBloomInkCanvasProps {
  storageKey: string;
  tool: NoteBloomInkTool;
  inkColor: string;
  strokeWidth: number;
  undoSignal: number;
  clearSignal: number;
  onHasStrokesChange?: (hasInk: boolean) => void;
}

/**
 * Interactive OneNote-style freehand ink & highlighter canvas layered over the A4 page.
 * Pointer events pass through cleanly in `"text"` mode while keeping drawn strokes visible.
 */
export function NoteBloomInkCanvas({
  storageKey,
  tool,
  inkColor,
  strokeWidth,
  undoSignal,
  clearSignal,
  onHasStrokesChange,
}: NoteBloomInkCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const historyRef = useRef<string[]>([]);
  const lastUndoRef = useRef(undoSignal);
  const lastClearRef = useRef(clearSignal);

  const persistCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL("image/png");
      window.localStorage.setItem(storageKey, dataUrl);
      onHasStrokesChange?.(historyRef.current.length > 0);
    } catch {
      // Ignore storage quota issues.
    }
  }, [onHasStrokesChange, storageKey]);

  const drawFromDataUrl = useCallback((dataUrl: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    };
    img.src = dataUrl;
  }, []);

  // Size canvas cleanly to match container & load/preserve strokes for this page
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;

    const resizePreservingInk = () => {
      if (!parent) return;
      const nextWidth = Math.max(parent.clientWidth, 420);
      const nextHeight = Math.max(parent.clientHeight, 520);
      if (canvas.width === nextWidth && canvas.height === nextHeight) return;
      const prevInk = historyRef.current[historyRef.current.length - 1] || "";
      canvas.width = nextWidth;
      canvas.height = nextHeight;
      if (prevInk) drawFromDataUrl(prevInk);
    };

    try {
      const saved = window.localStorage.getItem(storageKey) || "";
      historyRef.current = saved ? [saved] : [];
      if (parent) {
        canvas.width = Math.max(parent.clientWidth, 420);
        canvas.height = Math.max(parent.clientHeight, 520);
      }
      drawFromDataUrl(saved);
      onHasStrokesChange?.(Boolean(saved));
    } catch {
      historyRef.current = [];
      onHasStrokesChange?.(false);
    }

    if (!parent || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(resizePreservingInk);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [drawFromDataUrl, onHasStrokesChange, storageKey]);

  // Handle Undo
  useEffect(() => {
    if (undoSignal === lastUndoRef.current) return;
    lastUndoRef.current = undoSignal;
    if (historyRef.current.length === 0) return;
    historyRef.current.pop();
    const prev = historyRef.current[historyRef.current.length - 1] || "";
    drawFromDataUrl(prev);
    try {
      if (prev) window.localStorage.setItem(storageKey, prev);
      else window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors.
    }
    onHasStrokesChange?.(historyRef.current.length > 0);
  }, [drawFromDataUrl, onHasStrokesChange, storageKey, undoSignal]);

  // Handle Clear All
  useEffect(() => {
    if (clearSignal === lastClearRef.current) return;
    lastClearRef.current = clearSignal;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    historyRef.current = [];
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors.
    }
    onHasStrokesChange?.(false);
  }, [clearSignal, onHasStrokesChange, storageKey]);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(rect.width, 1);
    const scaleY = canvas.height / Math.max(rect.height, 1);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (tool === "text") return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = getPoint(e);

    ctx.save();
    if (tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(18, strokeWidth * 5);
    } else if (tool === "highlighter") {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = Math.max(16, strokeWidth * 4.5);
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = strokeWidth;
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.01, y + 0.01);
    ctx.stroke();
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || tool === "text") return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function finishStroke() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.restore();
    try {
      const snap = canvas.toDataURL("image/png");
      historyRef.current = [...historyRef.current.slice(-24), snap];
      persistCanvas();
    } catch {
      // Ignore canvas snapshot failures.
    }
  }

  return (
    <canvas
      ref={canvasRef}
      aria-label="Freehand notebook ink canvas"
      className={`nb-ink-canvas ${tool !== "text" ? `tool-${tool}` : ""}`}
      style={{ pointerEvents: tool === "text" ? "none" : "auto" }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
    />
  );
}
