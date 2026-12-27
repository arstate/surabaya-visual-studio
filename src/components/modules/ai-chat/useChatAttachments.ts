import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_ATTACHMENTS, type PendingAttachment } from "./chat-config";
import type { ChatAttachment } from "@/types/studio";

export function useChatAttachments() {
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [uploadNotice, setUploadNotice] = useState("");
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);

  const uploadAbortRef = useRef<AbortController | null>(null);

  const clearPendingPreviews = useCallback((items: PendingAttachment[]) => {
    for (const item of items) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
  }, []);

  const uploadSingleFile = useCallback(async (file: File) => {
    const localId = `loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    const kind: ChatAttachment["kind"] = isImage
      ? "image"
      : /\.pdf$/i.test(file.name) || file.type === "application/pdf"
        ? "pdf"
        : /\.(txt|md|csv|json)$/i.test(file.name) || file.type.startsWith("text/")
          ? "text"
          : "file";
    const displayName =
      file.name && file.name.trim()
        ? file.name
        : `gambar-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.png`;

    if (file.size > 10 * 1024 * 1024) {
      setPendingAttachments((prev) => [
        ...prev,
        {
          localId,
          name: displayName,
          mime: file.type || "application/octet-stream",
          sizeBytes: file.size,
          kind,
          uploading: false,
          error: "Maks 10 MB",
        },
      ]);
      return;
    }

    const previewUrl = isImage ? URL.createObjectURL(file) : undefined;

    setPendingAttachments((prev) => [
      ...prev,
      {
        localId,
        name: displayName,
        mime: file.type || (isImage ? "image/png" : "application/octet-stream"),
        sizeBytes: file.size,
        kind,
        previewUrl,
        uploading: true,
      },
    ]);

    try {
      const form = new FormData();
      form.append("file", file, displayName);
      if (!uploadAbortRef.current || uploadAbortRef.current.signal.aborted) {
        uploadAbortRef.current = new AbortController();
      }
      const res = await fetch("/api/ai/attachments", {
        method: "POST",
        body: form,
        signal: uploadAbortRef.current.signal,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        attachment?: ChatAttachment;
        error?: string;
      };
      if (res.status === 401 || res.status === 403) {
        setPendingAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  uploading: false,
                  error: res.status === 401 ? "Sesi berakhir" : "Akses ditolak",
                }
              : item,
          ),
        );
        return;
      }
      if (!res.ok || !data.ok || !data.attachment) {
        setPendingAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? { ...item, uploading: false, error: data.error || "Gagal unggah" }
              : item,
          ),
        );
        return;
      }
      setPendingAttachments((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                name: data.attachment!.name,
                uploading: false,
                uploaded: data.attachment,
              }
            : item,
        ),
      );
    } catch {
      setPendingAttachments((prev) =>
        prev.map((item) =>
          item.localId === localId ? { ...item, uploading: false, error: "Gagal unggah" } : item,
        ),
      );
    }
  }, []);

  const handleFilesSelected = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      setUploadNotice("");
      const available = Math.max(0, MAX_ATTACHMENTS - pendingAttachments.length);
      if (available === 0) {
        setUploadNotice(`Maksimal ${MAX_ATTACHMENTS} lampiran per pesan.`);
        return;
      }
      const picked = list.slice(0, available);
      if (list.length > available) {
        setUploadNotice(`Hanya ${available} berkas pertama ditambahkan (maks ${MAX_ATTACHMENTS}).`);
      }
      for (const f of picked) {
        void uploadSingleFile(f);
      }
    },
    [pendingAttachments.length, uploadSingleFile],
  );

  const pendingRef = useRef<PendingAttachment[]>([]);
  pendingRef.current = pendingAttachments;
  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
      clearPendingPreviews(pendingRef.current);
    };
  }, [clearPendingPreviews]);

  const removePendingAttachment = (localId: string) => {
    setPendingAttachments((prev) => {
      const target = prev.find((p) => p.localId === localId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.localId !== localId);
    });
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const files: File[] = [];
    for (const item of items) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      handleFilesSelected(files);
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFiles(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer?.files?.length) {
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
      return;
    }
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    handleFilesSelected(e.dataTransfer.files);
  };

  return {
    pendingAttachments,
    setPendingAttachments,
    uploadNotice,
    setUploadNotice,
    isDraggingFiles,
    clearPendingPreviews,
    handleFilesSelected,
    removePendingAttachment,
    handleComposerPaste,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  };
}
