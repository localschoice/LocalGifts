import { Check } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { journeySteps } from '@/lib/constants/purchaseFlow';

/**
 * Checkout step indicator. 23 Nov 2026 purchase flow: `steps` comes from journeySteps() (lib/constants/purchaseFlow.js), so each of the six
 * journeys shows only its own steps. Without `steps`: the Gift Flow V4.4 three stages (How & for whom, Occasion & card, Review & pay).
 */
export function CheckoutStepper({ current, steps: journey = null }) {
  const { t } = useLocalization();
  const steps = journey ?? journeySteps({ isGift: true, flow: null, t });
  const currentIndex = steps.findIndex((s) => s.key === (current === 'payment' ? 'review' : current));

  return (
    <div className="flex flex-1 items-center justify-center gap-2">
      {steps.map((step, i) => {
        const isCompleted = i < currentIndex;
        const isActive = i === currentIndex;

        return (
          <div key={step.key} className="flex items-center gap-2">
            {i > 0 && (
              <div
                className={`h-0.5 w-6 rounded-full transition-colors duration-300 ${
                  i <= currentIndex ? 'bg-primary' : 'bg-border'
                }`}
              />
            )}
            <div
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-all duration-300 ${
                isActive
                  ? 'bg-primary/10 text-primary font-semibold'
                  : isCompleted
                  ? 'text-foreground font-medium'
                  : 'text-muted-foreground'
              }`}
            >
              <span
                className={`flex size-4.5 items-center justify-center rounded-full text-[11px] font-bold transition-all duration-300 ${
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : isCompleted
                    ? 'bg-emerald-600 text-white'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {isCompleted ? <Check className="size-3 stroke-[3]" /> : i + 1}
              </span>
              {/* the active stage keeps its name on a phone too ("2/3 Occasion & card") */}
              <span className={`text-xs ${isActive ? 'inline' : 'hidden sm:inline'}`} data-testid={isActive ? 'checkout-stage-label' : undefined}>
                {isActive && <span className="sm:hidden">{i + 1}/{steps.length} </span>}{step.label}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
