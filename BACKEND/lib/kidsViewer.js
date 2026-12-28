/**
 * LocalGifts for Kids preview access (client 28 Dec 2026: "Keep Kids publicly disabled in all regions, with restricted preview access").
 * One request-scoped value: who is asking for Kids content. Set by middleware/kidsViewerContext.js for Kids requests only and read by
 * services/kids.service.js, so every Kids endpoint (status, catalogue, Give, themes, collections, occasion pages, carousels, family)
 * follows the same public / preview rule without each one passing the viewer along.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const store = new AsyncLocalStorage();

/** Runs `fn` with this viewer: `{ email }` for a signed-in adult, `{ child: true }` for a child-mode request. */
export function runWithKidsViewer(viewer, fn) {
  return store.run({ email: viewer?.email ? String(viewer.email).trim().toLowerCase() : null, child: viewer?.child === true }, fn);
}

/** The current Kids viewer, or an anonymous one outside a Kids request. */
export function currentKidsViewer() {
  return store.getStore() ?? { email: null, child: false };
}
