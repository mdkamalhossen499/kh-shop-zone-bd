import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, GripVertical } from 'lucide-react';

interface DraggableSupportButtonProps {
  url: string;
  label: string;
}

interface Position {
  x: number;
  y: number;
}

const STORAGE_KEY = 'kh_support_btn_pos_v1';
const VIEWPORT_PADDING = 12;

export const DraggableSupportButton: React.FC<DraggableSupportButtonProps> = ({
  url,
  label,
}) => {
  const linkRef = useRef<HTMLAnchorElement | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

  const suppressNextClickRef = useRef(false);

  const clampPosition = useCallback((x: number, y: number): Position => {
    const el = linkRef.current;
    const width = el?.offsetWidth || 156;
    const height = el?.offsetHeight || 44;
    const maxX = Math.max(VIEWPORT_PADDING, window.innerWidth - width - VIEWPORT_PADDING);
    const maxY = Math.max(VIEWPORT_PADDING, window.innerHeight - height - VIEWPORT_PADDING);
    return {
      x: Math.min(Math.max(VIEWPORT_PADDING, x), maxX),
      y: Math.min(Math.max(VIEWPORT_PADDING, y), maxY),
    };
  }, []);

  // Restore saved position (if previously dragged) and keep clamped on window resize
  useEffect(() => {
    try {
      const savedRaw = window.localStorage.getItem(STORAGE_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as Partial<Position>;
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          setPosition(clampPosition(parsed.x, parsed.y));
        }
      }
    } catch {
      // ignore storage errors
    }

    const handleResize = () => {
      setPosition((prev) => (prev ? clampPosition(prev.x, prev.y) : null));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [clampPosition]);

  const handlePointerDown = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const el = linkRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
    suppressNextClickRef.current = false;

    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture fallback
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLAnchorElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) > 6) {
      state.moved = true;
      suppressNextClickRef.current = true;
      setIsDragging(true);
    }

    if (state.moved) {
      const next = clampPosition(state.originX + dx, state.originY + dy);
      setPosition(next);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLAnchorElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;

    if (state.moved) {
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      const finalPos = clampPosition(state.originX + dx, state.originY + dy);
      setPosition(finalPos);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(finalPos));
      } catch {
        // ignore storage quota errors
      }
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 120);
    }

    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = null;
    setIsDragging(false);

    try {
      if (linkRef.current?.hasPointerCapture(e.pointerId)) {
        linkRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (suppressNextClickRef.current || dragStateRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClickRef.current = false;
    }
  };

  return (
    <a
      ref={linkRef}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (চাপ দিয়ে সরানো যাবে)`}
      title="ক্লিক করে সাপোর্টে যান অথবা ধরে স্ক্রিনের যেকোনো জায়গায় সরান"
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onClick={handleClick}
      style={
        position
          ? {
              left: 0,
              top: 0,
              transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
            }
          : undefined
      }
      className={`fixed z-30 min-h-[44px] pl-2.5 pr-4 py-2.5 rounded-full bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-bold shadow-lg flex items-center gap-1.5 select-none touch-none ${
        position ? '' : 'bottom-4 right-4'
      } ${
        isDragging
          ? 'cursor-grabbing scale-105 shadow-2xl ring-2 ring-white/50'
          : 'cursor-grab transition-transform duration-150 hover:scale-[1.03]'
      }`}
    >
      <GripVertical className="w-3.5 h-3.5 opacity-75 shrink-0" aria-hidden="true" />
      <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="whitespace-nowrap">{label}</span>
    </a>
  );
};
