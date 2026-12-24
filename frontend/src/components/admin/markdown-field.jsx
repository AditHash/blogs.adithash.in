"use client";

import { useImperativeHandle, useRef } from "react";
import { flushSync } from "react-dom";
import {
  Bold, Code, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Quote, SquareCode, Table,
} from "lucide-react";
import { IMAGE_TYPES } from "@/lib/admin-client";
import { block, edits } from "@/lib/text-edits";

const TOOLS = [
  ["bold", "Bold (Ctrl+B)", Bold],
  ["italic", "Italic (Ctrl+I)", Italic],
  ["heading2", "Heading", Heading2],
  ["heading3", "Subheading", Heading3],
  ["link", "Link (Ctrl+K)", Link2],
  ["quote", "Quote", Quote],
  ["bullets", "Bulleted list", List],
  ["numbers", "Numbered list", ListOrdered],
  ["code", "Inline code (Ctrl+E)", Code],
  ["codeBlock", "Code block", SquareCode],
  ["table", "Table", Table],
];
// Tab is left alone, so the keyboard can always leave the text box.
const SHORTCUTS = { b: "bold", i: "italic", k: "link", e: "code", "]": "indent", "[": "outdent" };

export default function MarkdownField({ ref, value, onChange, onImages, disabled, tools }) {
  const area = useRef(null);
  const picker = useRef(null);

  const apply = (edit) => {
    const box = area.current;
    const { start, end, text, select } = edit(box.value, box.selectionStart, box.selectionEnd);
    box.focus();
    box.setSelectionRange(start, end);
    // This old command is the only way to change the text and keep the browser's undo history.
    if (!document.execCommand("insertText", false, text)) {
      box.setRangeText(text, start, end, "end");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    }
    box.setSelectionRange(start + select[0], start + select[1]);
  };

  useImperativeHandle(ref, () => ({
    insertBlock: (text) => apply(block(text, [text.length, text.length])),
    /** Swap text without moving the caret, for uploads that finish while the author types. */
    swap: (from, to) => {
      const box = area.current;
      const at = box.value.indexOf(from);
      if (at === -1) return;
      const shift = (position) => (position > at ? Math.max(at, position + to.length - from.length) : position);
      const selection = [shift(box.selectionStart), shift(box.selectionEnd)];
      const { scrollTop } = box;
      flushSync(() => onChange(box.value.replace(from, () => to)));
      box.setSelectionRange(...selection);
      box.scrollTop = scrollTop;
    },
  }));

  const onKeyDown = (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const name = SHORTCUTS[event.key.toLowerCase()];
    if (!name) return;
    event.preventDefault();
    apply(edits[name]);
  };

  const onPaste = (event) => {
    const { files } = event.clipboardData;
    // Office apps offer a picture of copied text as well. Prefer the text then.
    if (!files.length || event.clipboardData.getData("text/plain").trim()) return;
    event.preventDefault();
    onImages([...files]);
  };

  const onDrop = (event) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    onImages([...event.dataTransfer.files]);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border px-1 py-1">
        <div role="group" aria-label="Formatting" className="flex flex-wrap">
          {TOOLS.map(([name, label, Icon]) => (
            <button key={name} type="button" title={label} aria-label={label} disabled={disabled} onClick={() => apply(edits[name])} className="icon-button size-9">
              <Icon size={17} aria-hidden="true" />
            </button>
          ))}
          <button type="button" title="Add images" aria-label="Add images" disabled={disabled} onClick={() => picker.current.click()} className="icon-button size-9">
            <ImagePlus size={17} aria-hidden="true" />
          </button>
          <input
            ref={picker}
            type="file"
            accept={IMAGE_TYPES.join(",")}
            multiple
            hidden
            aria-label="Choose images"
            onChange={(event) => {
              onImages([...event.target.files]);
              event.target.value = "";
            }}
          />
        </div>
        {tools}
      </div>
      <textarea
        ref={area}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={onDrop}
        readOnly={disabled}
        aria-label="Article text in Markdown"
        placeholder="Write in Markdown. Paste or drop images anywhere."
        spellCheck
        className="min-h-0 w-full flex-1 resize-none bg-transparent p-4 font-mono text-base leading-7 placeholder:text-secondary focus-visible:outline-offset-[-2px] sm:p-5 sm:text-[0.9rem]"
      />
    </div>
  );
}
