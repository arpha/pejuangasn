'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eraser,
  Grid,
  Maximize2,
  Minimize2,
  PenTool,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface ScratchpadProps {
  sessionKey: string;
  questionKey: string;
  onClose?: () => void;
  className?: string;
  defaultExpanded?: boolean;
  canvasHeight?: number;
  hideHint?: boolean;
}

type ScratchMode = 'draw' | 'text';
type DrawTool = 'pen' | 'eraser';

const PEN_COLORS = [
  { label: 'Hitam', value: '#0f172a' },
  { label: 'Biru', value: '#2563eb' },
  { label: 'Merah', value: '#dc2626' },
  { label: 'Hijau', value: '#16a34a' },
  { label: 'Emas', value: '#d97706' },
] as const;

const LINE_WIDTHS = [
  { label: 'Tipis', value: 2 },
  { label: 'Sedang', value: 4 },
  { label: 'Tebal', value: 7 },
] as const;

interface StoredScratch {
  imageDataUrl?: string;
  textNote?: string;
}

function getStorageKey(sessionKey: string, questionKey: string) {
  return `kawanasn-scratch:${sessionKey}:${questionKey}`;
}

export default function Scratchpad({
  sessionKey,
  questionKey,
  onClose,
  className,
  defaultExpanded = false,
  canvasHeight,
  hideHint = false,
}: ScratchpadProps) {
  const [mode, setMode] = useState<ScratchMode>('draw');
  const [tool, setTool] = useState<DrawTool>('pen');
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0].value);
  const [lineWidth, setLineWidth] = useState<number>(LINE_WIDTHS[0].value);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [textNote, setTextNote] = useState<string>('');
  const [undoStack, setUndoStack] = useState<string[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const latestImageRef = useRef<string>('');
  const textNoteRef = useRef<string>('');

  useEffect(() => {
    textNoteRef.current = textNote;
  }, [textNote]);

  const persistScratch = useCallback(
    (imageDataUrl: string, note: string) => {
      try {
        const payload: StoredScratch = {
          imageDataUrl: imageDataUrl || undefined,
          textNote: note || undefined,
        };
        if (!payload.imageDataUrl && !payload.textNote) {
          sessionStorage.removeItem(getStorageKey(sessionKey, questionKey));
        } else {
          sessionStorage.setItem(getStorageKey(sessionKey, questionKey), JSON.stringify(payload));
        }
      } catch {
        // Ignore sessionStorage quota errors gracefully
      }
    },
    [sessionKey, questionKey]
  );

  const drawDataUrlToCanvas = useCallback((dataUrl?: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!dataUrl) return;

    const img = new Image();
    img.onload = () => {
      const currentCanvas = canvasRef.current;
      const currentCtx = currentCanvas?.getContext('2d');
      if (!currentCanvas || !currentCtx) return;
      currentCtx.save();
      currentCtx.globalCompositeOperation = 'source-over';
      currentCtx.clearRect(0, 0, currentCanvas.width, currentCanvas.height);
      currentCtx.drawImage(img, 0, 0, currentCanvas.width, currentCanvas.height);
      currentCtx.restore();
    };
    img.src = dataUrl;
  }, []);

  // Resize canvas to match container dimensions cleanly without losing strokes
  const syncCanvasDimensions = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const targetWidth = Math.max(280, Math.floor(rect.width));
    const targetHeight = isExpanded ? 380 : 250;

    if (canvas.width === targetWidth && canvas.height === targetHeight) return;

    const snapshot = latestImageRef.current;
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    if (snapshot) {
      drawDataUrlToCanvas(snapshot);
    }
  }, [isExpanded, drawDataUrlToCanvas]);

  // Load stored scratch whenever questionKey or sessionKey changes
  useEffect(() => {
    let loadedImage = '';
    let loadedNote = '';
    try {
      const raw = sessionStorage.getItem(getStorageKey(sessionKey, questionKey));
      if (raw) {
        const parsed = JSON.parse(raw) as StoredScratch;
        loadedImage = parsed.imageDataUrl || '';
        loadedNote = parsed.textNote || '';
      }
    } catch {
      // Ignore malformed storage
    }

    latestImageRef.current = loadedImage;
    setTextNote(loadedNote);
    setUndoStack([]);
    syncCanvasDimensions();
    drawDataUrlToCanvas(loadedImage);
  }, [sessionKey, questionKey, syncCanvasDimensions, drawDataUrlToCanvas]);

  // Keep canvas dimensions synced on window resize or expand toggle
  useEffect(() => {
    if (mode !== 'draw') return;
    syncCanvasDimensions();
    const handleResize = () => syncCanvasDimensions();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [mode, isExpanded, syncCanvasDimensions]);

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    // Save snapshot for undo before new stroke
    const prevSnapshot = latestImageRef.current;
    setUndoStack((prev) => [...prev.slice(-19), prevSnapshot]);

    const pos = getPointerPos(e);
    isDrawingRef.current = true;
    lastPointRef.current = pos;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = tool === 'eraser' ? Math.max(16, lineWidth * 4) : lineWidth;
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = penColor;
    }

    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(pos.x + 0.01, pos.y + 0.01);
    ctx.stroke();
    ctx.restore();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const last = lastPointRef.current;
    if (!canvas || !ctx || !last) return;

    const pos = getPointerPos(e);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = tool === 'eraser' ? Math.max(16, lineWidth * 4) : lineWidth;
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = penColor;
    }

    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    ctx.restore();

    lastPointRef.current = pos;
  };

  const finishStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    latestImageRef.current = dataUrl;
    persistScratch(dataUrl, textNoteRef.current);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    latestImageRef.current = previous;
    drawDataUrlToCanvas(previous);
    persistScratch(previous, textNote);
  };

  const handleClear = () => {
    if (mode === 'draw') {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        setUndoStack((prev) => [...prev.slice(-19), latestImageRef.current]);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      latestImageRef.current = '';
      persistScratch('', textNote);
    } else {
      setTextNote('');
      persistScratch(latestImageRef.current, '');
    }
  };

  const handleNoteChange = (val: string) => {
    setTextNote(val);
    persistScratch(latestImageRef.current, val);
  };

  return (
    <div
      className={cn(
        'rounded-2xl border border-indigo-500/25 bg-card shadow-sm overflow-hidden transition-all',
        className
      )}
    >
      {/* Toolbar Header */}
      <div className="px-3.5 py-2.5 bg-muted/30 border-b border-border flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-extrabold text-foreground mr-1">Kertas Coretan</span>
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
            <button
              type="button"
              onClick={() => setMode('draw')}
              className={cn(
                'px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer',
                mode === 'draw'
                  ? 'bg-indigo-600 text-white'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <PenTool className="h-3 w-3" /> Gambar
            </button>
            <button
              type="button"
              onClick={() => setMode('text')}
              className={cn(
                'px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer',
                mode === 'text'
                  ? 'bg-indigo-600 text-white'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Type className="h-3 w-3" /> Catatan
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'draw' && (
            <>
              <Button
                type="button"
                size="sm"
                variant={tool === 'pen' ? 'default' : 'outline'}
                onClick={() => setTool('pen')}
                className={cn(
                  'h-7 px-2 text-[11px] font-bold rounded-lg',
                  tool === 'pen' && 'bg-indigo-600 hover:bg-indigo-700 text-white'
                )}
                title="Pena"
              >
                <PenTool className="h-3 w-3 mr-1" /> Pena
              </Button>
              <Button
                type="button"
                size="sm"
                variant={tool === 'eraser' ? 'default' : 'outline'}
                onClick={() => setTool('eraser')}
                className={cn(
                  'h-7 px-2 text-[11px] font-bold rounded-lg',
                  tool === 'eraser' && 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                )}
                title="Penghapus"
              >
                <Eraser className="h-3 w-3 mr-1" /> Hapus
              </Button>

              {tool === 'pen' && (
                <div className="flex items-center gap-1 px-1.5 border-l border-border">
                  {PEN_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setPenColor(c.value)}
                      title={c.label}
                      className={cn(
                        'h-4 w-4 rounded-full border transition-transform cursor-pointer',
                        penColor === c.value
                          ? 'scale-125 ring-2 ring-indigo-500 border-white'
                          : 'border-border opacity-80 hover:opacity-100'
                      )}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                </div>
              )}

              <div className="hidden sm:flex items-center gap-1 px-1.5 border-l border-border">
                {LINE_WIDTHS.map((w) => (
                  <button
                    key={w.value}
                    type="button"
                    onClick={() => setLineWidth(w.value)}
                    title={`Ketebalan ${w.label}`}
                    className={cn(
                      'px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer',
                      lineWidth === w.value
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    )}
                  >
                    {w.label}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                size="sm"
                variant={showGrid ? 'secondary' : 'outline'}
                onClick={() => setShowGrid((prev) => !prev)}
                className="h-7 px-2 text-[11px] font-bold rounded-lg"
                title="Tampilkan/Sembunyikan Kertas Kotak"
              >
                <Grid className="h-3 w-3" />
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                className="h-7 px-2 text-[11px] font-bold rounded-lg"
                title="Undo"
              >
                <Undo2 className="h-3 w-3" />
              </Button>
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleClear}
            className="h-7 px-2 text-[11px] font-bold rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
            title="Bersihkan coretan"
          >
            <Trash2 className="h-3 w-3 mr-1" /> Bersihkan
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="h-7 px-2 text-[11px] font-bold rounded-lg"
            title={isExpanded ? 'Perkecil' : 'Perbesar'}
          >
            {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          </Button>

          {onClose && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onClose}
              className="h-7 px-2 text-[11px] font-bold rounded-lg"
              title="Tutup Coretan"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Scratchpad Surface */}
      {mode === 'draw' ? (
        <div
          ref={containerRef}
          className="relative w-full bg-white overflow-hidden select-none"
          style={{
            height: canvasHeight ?? (isExpanded ? 380 : 250),
            backgroundImage: showGrid
              ? 'linear-gradient(to right, rgba(148, 163, 184, 0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.18) 1px, transparent 1px)'
              : undefined,
            backgroundSize: showGrid ? '20px 20px' : undefined,
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className="w-full h-full block cursor-crosshair touch-none"
          />
          {!hideHint && (
            <span className="pointer-events-none absolute bottom-1.5 right-2.5 text-[10px] font-semibold text-slate-400">
              Tersimpan otomatis per soal
            </span>
          )}
        </div>
      ) : (
        <div className="p-3 bg-muted/10">
          <textarea
            value={textNote}
            onChange={(e) => handleNoteChange(e.target.value)}
            placeholder="Tulis perhitungan cepat, rumus, atau eliminasi pilihan jawaban di sini... (tersimpan otomatis per soal)"
            rows={isExpanded ? 12 : 7}
            className="w-full rounded-xl border border-border bg-background p-3 text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
          />
        </div>
      )}
    </div>
  );
}
