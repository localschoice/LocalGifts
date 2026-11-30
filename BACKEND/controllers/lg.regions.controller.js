import { getRegions } from '../services/lg.regions.service.js';

// GET /api/lg/regions — public: every region with its places (location selector, 30 Nov 2026).
export async function getRegionsHandler(req, res) {
  try {
    const regions = await getRegions();
    res.set('Cache-Control', 'public, max-age=60');
    return res.status(200).json({ regions });
  } catch (err) {
    console.error('[lg.regions] getRegions error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
