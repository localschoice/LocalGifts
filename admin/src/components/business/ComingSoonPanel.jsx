export default function ComingSoonPanel({ title }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center">
      <p className="text-xs font-medium uppercase tracking-widest text-gold">{title}</p>
      <h1 className="mt-2 text-2xl font-semibold text-charcoal">Coming soon</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-fg">
        This part of Business OS is still being built. Check back soon.
      </p>
    </div>
  );
}
