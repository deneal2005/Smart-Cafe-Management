"use client";

import { useEffect } from "react";
import { track } from "./actions";

/** Records one anonymous view per page load (server de-duplicates per device). */
export function Track({ slug, type, meta }: { slug: string; type: Parameters<typeof track>[1]; meta?: Record<string, string> }) {
  const key = JSON.stringify(meta ?? {});
  useEffect(() => {
    track(slug, type, meta).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, type, key]);
  return null;
}
