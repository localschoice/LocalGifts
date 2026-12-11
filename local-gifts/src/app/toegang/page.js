// Access code page for the app address while it is restricted before launch (lib/siteHosts.js). Plain form post to /toegang/verify, so it
// works without JavaScript. Bilingual on one screen: the visitor has no language choice yet.
import { Logo } from '@/components/shared/Logo';
import { safeNext } from '@/lib/siteHosts';

export const metadata = {
  title: 'LocalGifts - Toegang',
  robots: { index: false, follow: false },
};

export default async function AccessPage({ searchParams }) {
  const params = await searchParams;
  const next = safeNext(params?.next);
  const wrong = params?.fout === '1';

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/50 to-background px-5 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-lg ring-1 ring-black/5" data-testid="access-gate">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <h1 className="text-center text-xl font-semibold">Binnenkort beschikbaar</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          De app is nu alleen open voor testers. Vul je toegangscode in.
        </p>
        <p className="mt-1 text-center text-xs text-muted-foreground">The app is open to testers only. Enter your access code.</p>

        <form method="post" action="/toegang/verify" className="mt-6 flex flex-col gap-3">
          <input type="hidden" name="next" value={next} />
          <label htmlFor="access-code" className="text-sm font-medium">Toegangscode / Access code</label>
          <input
            id="access-code"
            name="code"
            type="password"
            autoComplete="off"
            required
            autoFocus
            aria-invalid={wrong || undefined}
            aria-describedby={wrong ? 'access-error' : undefined}
            className="h-12 rounded-xl border border-input bg-background px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid="access-code"
          />
          {wrong && (
            <p id="access-error" role="alert" className="text-sm text-destructive" data-testid="access-error">
              Onjuiste code. Probeer het opnieuw. / Wrong code, please try again.
            </p>
          )}
          <button type="submit" className="h-12 rounded-xl bg-primary font-semibold text-primary-foreground" data-testid="access-submit">
            Doorgaan / Continue
          </button>
        </form>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          <a href="https://localgifts.nl" className="underline">localgifts.nl</a>
        </p>
      </div>
    </main>
  );
}
