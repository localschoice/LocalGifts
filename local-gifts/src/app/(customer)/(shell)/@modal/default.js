/**
 * @modal's default slot — rendered whenever no intercepted modal route is
 * active (i.e. almost always). Required by Next's parallel-routes
 * convention: a slot with no matching segment for the current URL falls
 * back to its own default.js instead of 404ing the whole layout.
 */
export default function ModalDefault() {
  return null;
}
