"use client";

import { useRef, useState, useTransition } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { uploadPublicImage } from "@/app/app/upload-actions";

/** Uploads on pick and posts the resulting file id through a hidden input named `name`. */
export function ImageUpload({
  name,
  purpose,
  initialId,
  label,
  aspect = "aspect-square",
  className,
  onChange,
}: {
  name: string;
  purpose: "logo" | "cover" | "menu" | "offer" | "reward";
  initialId?: string | null;
  label: string;
  aspect?: string;
  className?: string;
  onChange?: (url: string | null) => void;
}) {
  const [fileId, setFileId] = useState(initialId ?? "");
  const [pending, start] = useTransition();
  const ref = useRef<HTMLInputElement>(null);
  const url = fileId ? `/media/${fileId}` : null;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[13px] font-medium">{label}</span>
      <div className={cn("relative overflow-hidden rounded-[12px] border border-dashed border-line-strong bg-raised", aspect)}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
        ) : null}
        <button
          type="button"
          onClick={() => ref.current?.click()}
          className={cn("absolute inset-0 grid cursor-pointer place-items-center text-[13px] text-fg-2 transition-colors", url ? "bg-black/0 opacity-0 hover:bg-black/30 hover:opacity-100 focus-visible:opacity-100" : "hover:bg-sunken")}
          aria-label={url ? `Replace ${label}` : `Upload ${label}`}
        >
          {pending ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <span className={cn("flex flex-col items-center gap-1", url && "text-white")}>
              <ImagePlus className="size-5" strokeWidth={1.5} />
              {url ? "Replace" : "Upload"}
            </span>
          )}
        </button>
        {url && !pending && (
          <button
            type="button"
            onClick={() => {
              setFileId("");
              onChange?.(null);
            }}
            className="absolute right-1.5 top-1.5 grid size-7 cursor-pointer place-items-center rounded-full bg-black/55 text-white"
            aria-label={`Remove ${label}`}
          >
            <X className="size-3.5" strokeWidth={1.75} />
          </button>
        )}
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const fd = new FormData();
          fd.set("file", file);
          fd.set("purpose", purpose);
          start(async () => {
            const res = await uploadPublicImage(fd);
            if (res.ok) {
              setFileId(res.data.fileId);
              onChange?.(res.data.url);
            } else toast.error(res.error);
          });
        }}
      />
      <input type="hidden" name={name} value={fileId} />
      <span className="text-[12px] text-fg-3">JPEG, PNG or WebP, up to 5 MB</span>
    </div>
  );
}
