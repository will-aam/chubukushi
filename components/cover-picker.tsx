"use client";

import Image from "next/image";
import { Check, ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { coverImage, coverPreset, coverPresets } from "../lib/cover-options";
import { compressCoverImage, formatFileSize } from "../lib/image-compression";

type CompressionInfo = {
  originalSize: number;
  compressedSize: number;
  compressed: boolean;
};

export function CoverPicker({ current, disabled, canUpload, onChange, onFileChange, onCompressingChange }: {
  current?: string | null;
  disabled: boolean;
  canUpload: boolean;
  onChange?: () => void;
  onFileChange?: (file: File | null) => void;
  onCompressingChange?: (compressing: boolean) => void;
}) {
  const preset = coverPreset(current);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const selectionIdRef = useRef(0);
  const [choice, setChoiceValue] = useState<string>(preset?.id ?? (current ? "keep" : "none"));
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>();
  const [compressing, setCompressing] = useState(false);
  const [compressionInfo, setCompressionInfo] = useState<CompressionInfo | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const currentImage = current && !preset ? coverImage(current) : null;

  function setChoice(value: string) {
    if (choice === value) return;
    setChoiceValue(value);
    onChange?.();
  }

  function clearSelectedFile() {
    selectionIdRef.current += 1;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setFile(null);
    setPreview(undefined);
    setCompressionInfo(null);
    setCompressing(false);
    onFileChange?.(null);
    onCompressingChange?.(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  function removeImage() {
    if (choice === "custom" && file) {
      clearSelectedFile();
      setChoice(currentImage ? "keep" : preset?.id ?? "none");
    } else if (choice === "keep" && currentImage) {
      clearSelectedFile();
      setChoice("none");
    }
  }

  async function handleFileSelection(next: File | null) {
    if (!next) {
      clearSelectedFile();
      if (choice === "custom") setChoice(preset?.id ?? (current ? "keep" : "none"));
      return;
    }

    const selectionId = ++selectionIdRef.current;
    setCompressing(true);
    onCompressingChange?.(true);
    try {
      const result = await compressCoverImage(next);
      if (selectionIdRef.current !== selectionId) return;

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(result.file);
      previewUrlRef.current = nextUrl;

      setFile(result.file);
      setPreview(nextUrl);
      setCompressionInfo({
        originalSize: result.originalSize,
        compressedSize: result.compressedSize,
        compressed: result.compressed,
      });
      setChoice("custom");
      onFileChange?.(result.file);

      if (fileInput.current && typeof DataTransfer !== "undefined") {
        try {
          const transfer = new DataTransfer();
          transfer.items.add(result.file);
          fileInput.current.files = transfer.files;
        } catch {
          // Fallback ref in StudyEditor still supplies the compressed file
        }
      }
    } finally {
      if (selectionIdRef.current === selectionId) {
        setCompressing(false);
        onCompressingChange?.(false);
      }
    }
  }

  return (
    <fieldset className="cover-picker" disabled={disabled}>
      <legend>Capa do estudo</legend>
      <input type="hidden" name="coverChoice" value={choice === "keep" ? "" : choice} />
      <div className="cover-choices" aria-label="Capas disponíveis">
        {coverPresets.map((option) => (
          <button type="button" key={option.id} className="cover-choice" aria-pressed={choice === option.id} onClick={() => setChoice(option.id)}>
            <span className="cover-choice-image">
              <Image src={option.image} fill sizes="110px" alt="" />
              {choice === option.id && <Check size={14} className="cover-check" aria-hidden />}
            </span>
            <span>{option.label}</span>
          </button>
        ))}
      </div>
      <div className="cover-custom-row">
        <button type="button" className="chip" aria-pressed={choice === "none"} onClick={() => setChoice("none")}>Sem capa</button>
        {currentImage && <button type="button" className="chip" aria-pressed={choice === "keep"} onClick={() => setChoice("keep")}>Manter capa atual</button>}
        {file && choice !== "custom" && <button type="button" className="chip" onClick={() => setChoice("custom")}>Usar imagem enviada</button>}
      </div>
      {canUpload && <div className="cover-upload">
        <label htmlFor="cover-file"><ImagePlus size={16} aria-hidden />Enviar imagem <small>JPG, PNG, WebP ou AVIF · até 5 MB</small></label>
        <input ref={fileInput} id="cover-file" name="coverFile" type="file" accept=".jpg,.jpeg,.png,.webp,.avif"
          onChange={(event) => {
            void handleFileSelection(event.target.files?.[0] ?? null);
          }} />
        {compressing && <p className="mt-2 text-xs text-muted" role="status">Otimizando imagem…</p>}
      </div>}
      {((choice === "custom" && file && preview) || (choice === "keep" && currentImage)) && (
        <div className="cover-preview-row">
          <div className="cover-preview">
            <Image src={(choice === "custom" ? preview : currentImage)!} alt="Prévia da capa" fill sizes="120px" unoptimized />
          </div>
          <div className="cover-preview-meta">
            {choice === "custom" && file ? (
              <>
                <span className="max-w-full truncate text-xs text-white" title={file.name}>{file.name}</span>
                {compressionInfo && (
                  <small className="text-xs text-muted">
                    {compressionInfo.compressed && compressionInfo.compressedSize < compressionInfo.originalSize
                      ? `${file.type === "image/webp" ? "WebP" : "JPEG"} otimizado · ${formatFileSize(compressionInfo.originalSize)} → ${formatFileSize(compressionInfo.compressedSize)}`
                      : formatFileSize(compressionInfo.compressedSize)}
                  </small>
                )}
                {currentImage && <small className="text-xs text-muted">Ao salvar, a imagem anterior será excluída automaticamente.</small>}
              </>
            ) : (
              <span className="text-xs text-muted">Imagem anexada atualmente</span>
            )}
            <button type="button" className="chip chip-danger" onClick={removeImage}>
              <Trash2 size={14} aria-hidden />
              {choice === "custom" ? "Remover imagem" : "Excluir imagem"}
            </button>
          </div>
        </div>
      )}
      {currentImage && choice !== "keep" && choice !== "custom" && (
        <p className="mt-2 text-xs text-muted">
          {choice === "none" ? "A imagem atual será excluída do armazenamento ao salvar." : "A imagem enviada anteriormente será excluída ao salvar."}
        </p>
      )}
    </fieldset>
  );
}
