import 'dotenv/config';
import jwt from 'jsonwebtoken';

const token = jwt.sign({ sub: 'test-admin-id', role: 'admin', email: 'test@admin.local' }, process.env.JWT_SECRET, { expiresIn: '1h' });

// Reproduce exactly what the frontend's URLSearchParams(params) would send
// when `search`/`status` are JS `undefined` values in the params object.
const params = { search: undefined, status: undefined };
const q = new URLSearchParams(params).toString();
console.log('query string built from {search: undefined, status: undefined}:', q);

const res = await fetch(`http://localhost:3001/api/admin/lg-cards?${q}`, {
  headers: { Authorization: `Bearer ${token}` },
});
console.log('status:', res.status);
const body = await res.json();
console.log('total:', body.total, '| cards returned:', body.cards?.length);
