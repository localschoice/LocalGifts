'use client';

/**
 * LocalGifts for Kids (phase 1) - P03 Give (/kids/give). Same Give hero layout as the regular Give page, in Kids copy: "Who would you like
 * to make smile?" with "Help me choose", then the recipient tiles Mum / Dad / Grandma & grandad / A friend / Brother or sister / Someone
 * else. A tile prefills the existing Give answers (the checkout relationship; the name and address stay for the adult at checkout) and
 * opens the existing Give step "why", under /kids/give/... ; the existing steps, matching and results follow (display-safe Kids Gifts
 * only, decided by the server). The brief's free card entry ("Make something lovely") is not shown: the card library is not built yet.
 */
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { ArrowRight, Heart, Smile, Users, Sparkles, Baby, UserRound } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGiveStore } from '@/stores/giveStore';
import { KIDS_HERO_IMAGE } from '@/lib/kids/world';
import { KIDS_RECIPIENTS, setKidsRecipient } from '@/lib/kids/give';
import { cn } from '@/lib/utils';

const ICONS = { mum: Heart, dad: Smile, grandparents: Users, friend: Sparkles, sibling: Baby, other: UserRound };

export function KidsGiveScreen() {
  const { t } = useLocalization();
  const router = useRouter();
  const setRecipientRelationship = useGiveStore((s) => s.setRecipientRelationship);

  const start = (recipient) => {
    setKidsRecipient(recipient?.key ?? null);
    setRecipientRelationship(recipient?.relationship ?? null);
    router.push('/kids/give/wish');
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pb-24 pt-1 lg:max-w-5xl lg:gap-8 lg:px-8 lg:pt-4" data-testid="kids-give">
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        data-testid="kids-give-hero"
        className="relative -mx-4 overflow-hidden bg-accent lg:mx-0 lg:grid lg:grid-cols-2 lg:rounded-3xl lg:ring-1 lg:ring-black/5"
      >
        <div className="relative h-52 w-full sm:h-64 lg:order-2 lg:h-full lg:min-h-[380px]">
          <Image src={KIDS_HERO_IMAGE} alt="" fill priority sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover object-[70%_center]" unoptimized />
        </div>
        <div className="relative px-5 pb-6 pt-5 lg:flex lg:flex-col lg:justify-center lg:px-10 lg:py-12">
          <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-[var(--primary-text)]">{t('kids.give.eyebrow', 'GIVE A LITTLE LOVE')}</p>
          <h1 className="mt-1.5 text-[30px] font-extrabold leading-[1.08] tracking-tight text-foreground [overflow-wrap:anywhere] lg:text-5xl">{t('kids.give.title', 'Who would you like to make smile?')}</h1>
          <p className="mt-2 text-[15px] leading-snug text-muted-foreground lg:text-lg">{t('kids.give.body', "A little surprise can make someone's day.")}</p>
          <button
            type="button"
            onClick={() => start(null)}
            data-testid="kids-give-help"
            className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-bold text-primary-foreground shadow-md transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:w-fit lg:h-14 lg:text-lg"
          >
            {t('kids.give.help', 'Help me choose')} <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </motion.section>

      <section aria-labelledby="kids-give-recipients-h" className="space-y-3" data-testid="kids-give-recipients">
        <h2 id="kids-give-recipients-h" className="text-xl font-extrabold text-foreground lg:text-2xl">{t('kids.give.recipients', 'For someone you love')}</h2>
        <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-6 lg:gap-4">
          {KIDS_RECIPIENTS.map((r, i) => {
            const Icon = ICONS[r.key];
            return (
              <motion.button
                key={r.key}
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04 * i }}
                whileTap={{ scale: 0.96 }}
                onClick={() => start(r)}
                data-testid={`kids-give-recipient-${r.key}`}
                className="flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-2xl bg-card p-2.5 text-center shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className={cn('flex size-12 items-center justify-center rounded-full', r.tone)}>
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <span className="text-[13px] font-bold leading-tight text-foreground [overflow-wrap:anywhere] sm:text-sm">{t(r.labelKey, r.key)}</span>
              </motion.button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
