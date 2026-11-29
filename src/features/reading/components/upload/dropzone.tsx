"use client";

import { useRef, useState } from "react";
import { FileUp, UploadCloud } from "lucide-react";
import { MAX_UPLOAD_MB } from "@/lib/constants";
import { cn } from "@/lib/utils";
import styles from "./upload.module.css";

interface DropzoneProps {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}

export function Dropzone({ onFiles, disabled }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const pickMany = (fileList: FileList | null | undefined) => {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    onFiles(files);
  };

  return (
    <div
      className={cn(styles.dropzone, dragging && styles.dragging, disabled && styles.disabled)}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(event) => {
        if (disabled) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled) pickMany(event.dataTransfer.files);
      }}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label="Upload one or more .doc, .docx, or .pdf files"
      aria-disabled={disabled}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".doc,.docx,.pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
        hidden
        onChange={(event) => {
          pickMany(event.target.files);
          event.target.value = "";
        }}
      />
      <div className={styles.dropIcon} aria-hidden="true">
        <UploadCloud size={26} strokeWidth={1.8} />
      </div>
      <div className={styles.dropTitle}>Drop your test files here</div>
      <p className={styles.dropText}>
        or <span>browse from your device</span> to start or merge tests
      </p>
      <div className={styles.dropMeta}>
        <span>
          <FileUp size={13} />
          .doc / .docx / .pdf
        </span>
        <span aria-hidden="true">·</span>
        <span>Max {MAX_UPLOAD_MB} MB per file</span>
      </div>
    </div>
  );
}
