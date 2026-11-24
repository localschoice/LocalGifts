/**
 * Review #24 - the zod schemas keep plain English messages (also used as the lookup); this turns one into the shown,
 * translated text. Unknown messages fall back to themselves, so nothing ever renders blank.
 */
const KEYS = {
  'Invalid email address': 'auth.v.email',
  'Password is required': 'auth.v.password_required',
  'Name is required': 'auth.v.name_required',
  'Password must be at least 8 characters': 'auth.v.password_min',
  'Passwords do not match': 'auth.v.password_match',
  'You must agree to the Terms and Privacy Policy': 'auth.v.terms',
  'Your name is required': 'auth.v.owner_required',
  'Business name is required': 'auth.v.biz_required',
  'Choose a category': 'auth.v.category',
};

export function vmsg(t, error) {
  const msg = error?.message;
  if (!msg) return null;
  return KEYS[msg] ? t(KEYS[msg], msg) : msg;
}
