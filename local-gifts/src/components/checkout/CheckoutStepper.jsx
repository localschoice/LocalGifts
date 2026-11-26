import { Check } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { journeySteps } from '@/lib/constants/purchaseFlow';

/**
 * Checkout step indicator. Checkout V7 (24 Nov 2026): only the journey's own progress markers (journeySteps), each with its label on
 * every screen size - a number while open, a check once done. No separate "Step X of 3" text.
 */
export function CheckoutStepper({ current, steps: journey = null }) {
  const { t } = useLocalization();
  const steps = journey ?? journeySteps({ isGift: true, flow: null, t });
  const currentIndex = steps.findIndex((s) => s.key === (current === 'payment' ? 'review' : current));

  return (
    <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5 min-[360px]:gap-1 sm:gap-2" data-testid="checkout-stepper">
      {steps.map((step, i) => {
        const isCompleted = i < currentIndex;
        const isActive = i === currentIndex;

        return (
          <div key={step.key} className="flex items-center gap-0.5 min-[360px]:gap-1 sm:gap-2" data-step={step.key} data-state={isActive ? 'active' : isCompleted ? 'done' : 'todo'}>
            {i > 0 && (
              <div
                className={`h-0.5 w-2 rounded-full min-[360px]:w-3 sm:w-6 transition-colors duration-300 ${
                  i <= currentIndex ? 'bg-primary' : 'bg-border'
                }`}
              />
            )}
            <div
              className={`flex items-center gap-1 rounded-full px-1 py-1 transition-all duration-300 min-[360px]:gap-1.5 min-[360px]:px-2 sm:px-2.5 ${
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
              {/* Checkout V7: every step keeps its label; very small phones (< 360 px) get smaller text and tighter spacing instead */}
              <span className="whitespace-nowrap text-[10.5px] min-[360px]:text-xs" data-testid={isActive ? 'checkout-stage-label' : undefined}>{step.label}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
