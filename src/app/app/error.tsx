"use client";

import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/surface";

export default function AppError({ reset, error }: { reset: () => void; error: Error & { digest?: string } }) {
  return (
    <Card>
      <EmptyState title="This page could not load" action={<Button onClick={reset}>Try again</Button>}>
        Nothing was changed. If it keeps happening, contact support with reference {error.digest ?? "unknown"}.
      </EmptyState>
    </Card>
  );
}
