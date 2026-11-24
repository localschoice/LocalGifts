/**
 * GET /api/admin/taxonomy/impact?kind=category|preference|occasion&id=<uuid>
 */
import { getTaxonomyImpact, TAXONOMY_KIND } from '../services/admin.taxonomyImpact.service.js';

export async function getImpact(req, res) {
  try {
    const { kind, id } = req.query;
    if (!Object.values(TAXONOMY_KIND).includes(kind) || !id) {
      return res.status(400).json({ error: 'invalid_request', message: 'kind (category|preference|occasion) and id are required.' });
    }
    return res.status(200).json(await getTaxonomyImpact(kind, id));
  } catch (err) {
    console.error('[admin.taxonomyImpact] getImpact error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
