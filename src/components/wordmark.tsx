import Link from "next/link";

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 font-serif text-[26px] font-bold leading-none tracking-[-.06em] sm:text-[32px]">
      <svg aria-hidden viewBox="0 0 40 40" className="size-8 sm:size-10">
        <path d="M3 11h27v10a13.5 13.5 0 0 1-27 0Z" fill="#ed5125" />
        <path d="M29 14q14-2 6 8l-6 2" fill="none" stroke="#ed5125" strokeWidth="4" />
        <path d="M12 17v3m8-3v3m-9 4q5 6 11 0" fill="none" stroke="#281b14" strokeWidth="2.2" strokeLinecap="round"/>
        <path d="M2 37h30" stroke="#ed5125" strokeWidth="3" strokeLinecap="round"/>
      </svg>
      {process.env.PLATFORM_NAME ?? "Regulars"}
    </Link>
  );
}
