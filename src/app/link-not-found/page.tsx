import type { Metadata } from "next";

export const metadata: Metadata = { title: "Code not recognised" };

export default function LinkNotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-[34ch]">
        <span className="chit">Unknown code</span>
        <h1 className="mt-4 text-[22px] font-medium">This table code is not recognised</h1>
        <p className="mt-2 text-[15px] text-fg-2">It may have been typed incorrectly or retired. Ask the staff for the menu or a new card.</p>
      </div>
    </main>
  );
}
