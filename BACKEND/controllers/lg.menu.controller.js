/**
 * controllers/lg.menu.controller.js
 *
 * Public (no-auth) Menu & Prices endpoint: GET /api/lg/locations/:id/menu. The selection rule lives in services/lg.menu.service.js.
 * `items`/`categories` are the old response shape, kept so a browser tab still on the previous build keeps rendering during a release.
 */
import { getPublicMenu } from '../services/lg.menu.service.js';

function toLegacyShape(structured) {
  const items = (structured?.categories ?? []).flatMap((category) => category.items.map((item) => ({
    id: item.id,
    category: category.name,
    name_nl: item.name,
    name_en: item.name_en ?? item.name,
    description_nl: item.description ?? null,
    description_en: item.description_en ?? item.description ?? null,
    price: item.price_cents / 100,
    image_url: item.image_url ?? null,
  })));
  return { items, categories: (structured?.categories ?? []).map((c) => c.name) };
}

export async function getLocationMenu(req, res) {
  try {
    const menu = await getPublicMenu(req.params.id);
    if (!menu) return res.status(404).json({ error: 'Menu not found' });
    return res.status(200).json({ ...menu, ...toLegacyShape(menu.structured_menu) });
  } catch (err) {
    console.error('[lg.menu] getLocationMenu error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
