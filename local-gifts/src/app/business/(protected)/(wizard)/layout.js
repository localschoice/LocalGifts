/**
 * Full-screen wizard/confirmation routes (gift creation's 3 steps,
 * activation) — no TabBar (rule: "full-screen wizards/confirmations may
 * hide the tab bar"), but the same max-w-md content column as (shell) for
 * visual consistency across the app.
 */
export default function WizardLayout({ children }) {
  return <div className="mx-auto flex min-h-full flex-1 flex-col w-full max-w-md">{children}</div>;
}
