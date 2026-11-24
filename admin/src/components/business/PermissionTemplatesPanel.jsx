import { PERMISSION_TEMPLATES, PERMISSION_TEMPLATE_KEYS } from "@/lib/teamPermissions";

// Static reference panel — mirrors the design 1:1. Selecting a template
// happens in the invite/edit dialog; these cards are informational only.
export default function PermissionTemplatesPanel() {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-surface p-5">
        <h3 className="mb-3 text-sm font-semibold text-charcoal">Permission templates</h3>
        <ul className="divide-y divide-border">
          {PERMISSION_TEMPLATE_KEYS.map((key) => {
            const template = PERMISSION_TEMPLATES[key];
            return (
              <li key={key} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start gap-2.5">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-gold" />
                  <div>
                    <p className="text-sm font-medium text-charcoal">{template.label}</p>
                    <p className="text-xs text-muted-fg">{template.description}</p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-gold uppercase">
                  Template
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-lg border border-gold/30 bg-gold/5 p-4">
        <p className="text-xs text-muted-fg">
          <span className="font-semibold text-charcoal">Safety rules: </span>
          The last Owner cannot be removed. Ownership transfer is explicit. Invites expire and duplicate invites are
          blocked.
        </p>
      </div>
    </div>
  );
}
