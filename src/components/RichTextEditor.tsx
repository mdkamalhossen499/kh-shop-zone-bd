import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  Pilcrow,
  Palette,
  RemoveFormatting,
} from 'lucide-react';
import { sanitizePolicyHtml } from '../utils/sanitizeHtml';

interface RichTextEditorProps {
  editorKey: string;
  value: string;
  onChange: (cleanHtml: string) => void;
  placeholder?: string;
}

const COLOR_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'টিল (Teal)', value: '#0F766E' },
  { label: 'সবুজ (Emerald)', value: '#047857' },
  { label: 'নীল (Blue)', value: '#1D4ED8' },
  { label: 'লাল (Rose)', value: '#BE123C' },
  { label: 'কমলা (Amber)', value: '#B45309' },
  { label: 'বেগুনি (Violet)', value: '#6D28D9' },
  { label: 'গাঢ় কালো', value: '#0F172A' },
];

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  editorKey,
  value,
  onChange,
  placeholder = 'এখানে বাংলায় নীতিমালার বিস্তারিত লিখুন...',
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [customColor, setCustomColor] = useState('#0F766E');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizePolicyHtml(value);
    if (el.innerHTML !== sanitized) {
      el.innerHTML = sanitized;
    }
    savedRangeRef.current = null;
    // Intentionally sync DOM only when switching policy page or explicit reset
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorKey]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizePolicyHtml(el.innerHTML);
    onChange(cleaned);
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    const el = editorRef.current;
    if (!sel || sel.rangeCount === 0 || !el) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel || !savedRangeRef.current) return;
    sel.removeAllRanges();
    sel.addRange(savedRangeRef.current);
  };

  const runCommand = (cmd: string, cmdValue?: string) => {
    restoreSelection();
    try {
      document.execCommand('styleWithCSS', false, 'true');
    } catch {
      // ignore on browsers without styleWithCSS
    }
    try {
      document.execCommand(cmd, false, cmdValue);
    } catch {
      // fallback silently
    }
    saveSelection();
    emitChange();
  };

  const handleInsertParagraph = () => {
    restoreSelection();
    try {
      document.execCommand('insertParagraph', false);
    } catch {
      document.execCommand('insertHTML', false, '<p><br></p>');
    }
    saveSelection();
    emitChange();
  };

  const handleClearColorAndFormat = () => {
    restoreSelection();
    try {
      document.execCommand('removeFormat', false);
    } catch {
      // ignore
    }
    saveSelection();
    emitChange();
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Toolbar */}
      <div
        className="flex flex-wrap items-center gap-1.5 px-3 py-2 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700"
        role="toolbar"
        aria-label="রিচ টেক্সট এডিটর টুলবার"
      >
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('bold')}
          title="বোল্ড (Bold)"
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Bold className="w-3.5 h-3.5" />
          <span>বোল্ড</span>
        </button>

        <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />

        {/* Alignment Controls */}
        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 overflow-hidden">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runCommand('justifyLeft')}
            title="বামে অ্যালাইন (Left)"
            aria-label="বামে অ্যালাইন"
            className="h-8 px-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1 text-xs font-medium cursor-pointer border-r border-slate-200 dark:border-slate-700"
          >
            <AlignLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">বামে</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runCommand('justifyCenter')}
            title="মাঝখানে অ্যালাইন (Center)"
            aria-label="মাঝখানে অ্যালাইন"
            className="h-8 px-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1 text-xs font-medium cursor-pointer border-r border-slate-200 dark:border-slate-700"
          >
            <AlignCenter className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">মাঝে</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runCommand('justifyRight')}
            title="ডানে অ্যালাইন (Right)"
            aria-label="ডানে অ্যালাইন"
            className="h-8 px-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
          >
            <AlignRight className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">ডানে</span>
          </button>
        </div>

        <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />

        {/* Paragraph & Bullet List */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleInsertParagraph}
          title="নতুন প্যারাগ্রাফ তৈরি করুন"
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
        >
          <Pilcrow className="w-3.5 h-3.5" />
          <span>প্যারাগ্রাফ</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('insertUnorderedList')}
          title="বুলেট তালিকা"
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
        >
          <List className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">তালিকা</span>
        </button>

        <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />

        {/* Text Color Palette + Custom Picker */}
        <div className="flex items-center gap-1.5 px-2 h-8 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900">
          <Palette className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
          <div className="flex items-center gap-1">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setCustomColor(preset.value);
                  runCommand('foreColor', preset.value);
                }}
                title={`টেক্সট কালার: ${preset.label}`}
                aria-label={`টেক্সট কালার: ${preset.label}`}
                style={{ backgroundColor: preset.value }}
                className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-500 cursor-pointer hover:scale-110 transition-transform"
              />
            ))}
          </div>
          <label
            title="নিজের পছন্দমতো কালার বাছুন"
            className="inline-flex items-center cursor-pointer ml-0.5"
          >
            <input
              type="color"
              value={customColor}
              onMouseDown={saveSelection}
              onChange={(e) => {
                setCustomColor(e.target.value);
                runCommand('foreColor', e.target.value);
              }}
              aria-label="কাস্টম টেক্সট কালার"
              className="w-5 h-5 p-0 border-0 rounded cursor-pointer bg-transparent"
            />
          </label>
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleClearColorAndFormat}
          title="সিলেক্ট করা লেখার ফরম্যাট ও কালার রিসেট করুন"
          className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs inline-flex items-center gap-1 cursor-pointer"
        >
          <RemoveFormatting className="w-3.5 h-3.5" />
          <span className="hidden md:inline">রিসেট</span>
        </button>
      </div>

      {/* Editable Rich Text Area */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        onBlur={() => {
          saveSelection();
          emitChange();
        }}
        data-placeholder={placeholder}
        aria-label="পলিসি কনটেন্ট এডিটর"
        className="min-h-[280px] max-h-[460px] overflow-y-auto p-4 text-sm sm:text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed focus:outline-none [&_p]:mb-3 [&_div]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-3 [&_li]:mb-1 [&_strong]:font-bold [&_b]:font-bold empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
      />
    </div>
  );
};
