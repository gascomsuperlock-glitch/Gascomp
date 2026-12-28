export default function Loading() {
  return (
    <div className="min-h-screen animate-pulse bg-gs-sunken">
      <div className="h-[68px] border-b border-gs-line bg-white" />
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <div className="h-[360px] rounded-[var(--gs-radius-xl)] bg-white" />
        <div className="mt-12 h-64 rounded-[var(--gs-radius-xl)] bg-white" />
      </div>
    </div>
  );
}
