'use client';

/**
 * Kids phase 2, P16: add / edit a child profile (adult, regular red design). Only what the brief allows: nickname, preset avatar, age band,
 * optional birthday as day + month (both or neither; 29 Feb allowed). Never an email, photo or date of birth.
 */
import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { useLocalization } from '@/providers/LocalizationProvider';
import { AVATAR_KEYS, ChildAvatar } from './ChildAvatar';
import { AGE_BANDS, AGE_FALLBACK, DAYS_IN_MONTH, ageKey } from './useFamily';

const SELECT = 'h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 md:text-sm';

export function validateChildForm(f) {
  const errors = {};
  const nick = f.nickname.trim();
  if (nick.length < 1 || nick.length > 24) errors.nickname = 'kf.form.err_nickname';
  if (!AGE_BANDS.includes(f.age_band)) errors.age_band = 'kf.form.err_age';
  const d = f.birthday_day ? Number(f.birthday_day) : null;
  const m = f.birthday_month ? Number(f.birthday_month) : null;
  if ((d == null) !== (m == null)) errors.birthday = 'kf.form.err_birthday';
  else if (d != null && d > DAYS_IN_MONTH[m - 1]) errors.birthday = 'kf.form.err_day';
  return errors;
}

function initialForm(child) {
  return {
    nickname: child?.nickname ?? '',
    avatar_key: child?.avatar_key ?? AVATAR_KEYS[0],
    age_band: child?.age_band ?? '',
    birthday_day: child?.birthday_day ? String(child.birthday_day) : '',
    birthday_month: child?.birthday_month ? String(child.birthday_month) : '',
  };
}

/** `child` null = add. onSave(body) returns a promise; server errors are shown in the sheet. */
export function ChildFormSheet({ open, onOpenChange, child = null, onSave, saving = false, serverError = null }) {
  const { t } = useLocalization();
  const [form, setForm] = useState(() => initialForm(child));
  const [touched, setTouched] = useState(false);
  const errors = validateChildForm(form);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const submit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length || saving) return;
    const d = form.birthday_day ? Number(form.birthday_day) : null;
    const m = form.birthday_month ? Number(form.birthday_month) : null;
    onSave({ nickname: form.nickname.trim(), avatar_key: form.avatar_key, age_band: form.age_band, birthday_day: d, birthday_month: m });
  };

  const maxDay = form.birthday_month ? DAYS_IN_MONTH[Number(form.birthday_month) - 1] : 31;
  const err = (k) => (touched && errors[k] ? <p className="text-sm font-medium text-destructive" data-testid={`child-form-error-${k}`}>{t(errors[k])}</p> : null);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent data-testid="child-form">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <SheetHeader>
            <SheetTitle className="text-lg font-extrabold text-navy">{child ? t('kf.form.edit_title', 'Edit profile') : t('kf.form.add_title', 'Add child profile')}</SheetTitle>
            <button type="button" onClick={() => onOpenChange(false)} aria-label={t('kids.common.close', 'Close')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-5 px-5 pb-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
              {t('kids.profile.nickname', 'Nickname')}
              <Input value={form.nickname} onChange={set('nickname')} maxLength={24} autoComplete="off" className="h-11" aria-invalid={touched && !!errors.nickname} data-testid="child-form-nickname" />
              <span className="text-xs font-normal text-muted-foreground">{t('kf.form.nickname_hint', 'A nickname only, no full name.')}</span>
              {err('nickname')}
            </label>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-sm font-semibold text-navy">{t('kids.profile.avatar', 'Choose an avatar')}</legend>
              <div className="grid grid-cols-4 gap-2" role="radiogroup">
                {AVATAR_KEYS.map((key) => {
                  const selected = form.avatar_key === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={t(`kf.avatar.${key}`, key)}
                      onClick={() => set('avatar_key')(key)}
                      data-testid={`child-form-avatar-${key}`}
                      className={`flex flex-col items-center gap-1 rounded-2xl border p-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${selected ? 'border-primary bg-accent font-semibold text-primary' : 'border-border hover:bg-muted/50'}`}
                    >
                      <ChildAvatar avatarKey={key} size="sm" />
                      <span>{t(`kf.avatar.${key}`, key)}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-sm font-semibold text-navy">{t('kids.profile.age', 'Age group')}</legend>
              <div className="flex flex-wrap gap-2" role="radiogroup">
                {AGE_BANDS.map((band) => {
                  const selected = form.age_band === band;
                  return (
                    <button
                      key={band}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => set('age_band')(band)}
                      data-testid={`child-form-age-${band}`}
                      className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground hover:bg-muted/50'}`}
                    >
                      {t(ageKey(band), AGE_FALLBACK[band])}
                    </button>
                  );
                })}
              </div>
              {err('age_band')}
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold text-navy">
                {t('kids.profile.birthday', 'Birthday (day and month)')} <span className="font-normal text-muted-foreground">· {t('kids.common.optional', 'Optional')}</span>
              </legend>
              <div className="grid grid-cols-[5.5rem_1fr] gap-2">
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {t('kf.form.day', 'Day')}
                  <select value={form.birthday_day} onChange={set('birthday_day')} className={SELECT} data-testid="child-form-day">
                    <option value="">{t('kf.form.none', '-')}</option>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d} disabled={d > maxDay}>{d}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {t('kf.form.month', 'Month')}
                  <select value={form.birthday_month} onChange={set('birthday_month')} className={SELECT} data-testid="child-form-month">
                    <option value="">{t('kf.form.none', '-')}</option>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{t(`kf.month.${m}`, String(m))}</option>)}
                  </select>
                </label>
              </div>
              <span className="text-xs text-muted-foreground">{t('kf.form.birthday_hint', 'Optional. Day and month only, never a year.')}</span>
              {err('birthday')}
            </fieldset>
            <p className="text-xs text-muted-foreground">{t('kf.form.privacy', 'We never ask for a child’s email address, photo or date of birth.')}</p>
            {serverError && <p role="alert" className="text-sm font-medium text-destructive" data-testid="child-form-server-error">{serverError}</p>}
          </SheetBody>
          <SheetFooter>
            <button type="submit" disabled={saving} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" data-testid="child-form-submit">
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {child ? t('kf.form.save', 'Save') : t('kids.profile.create', 'Create profile')}
            </button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
