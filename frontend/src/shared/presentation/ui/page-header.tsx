/** Dashboard page title plus its one-line purpose, closed by a dashed printer rule (the slip header). Rises in once on mount. */
export function PageHeader({ title, purpose }: { title: string; purpose?: string }) {
  return (
    <header className="sm-enter-self mb-8 flex flex-col gap-2">
      <h1 className="text-[1.85rem] leading-[1.1] font-medium tracking-[-0.03em] text-balance text-ink sm:text-[2.2rem]">{title}</h1>
      {purpose ? <p className="max-w-[60ch] text-[15px] leading-relaxed text-ink-muted">{purpose}</p> : null}
      <hr aria-hidden className="rule-dashed mt-4" />
    </header>
  );
}
