import 'dotenv/config';
import jwt from 'jsonwebtoken';

const token = jwt.sign({ sub: 'test-admin-id', role: 'admin', email: 'test@admin.local' }, process.env.JWT_SECRET, { expiresIn: '1h' });

// Reproduce the FIXED listCards logic: filter out undefined before building URLSearchParams.
const params = { search: undefined, status: undefined };
const cleaned = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ""));
const q = new URLSearchParams(cleaned).toString();
console.log('fixed query string:', JSON.stringify(q));

const res = await fetch(`http://localhost:3001/api/admin/lg-cards${q ? `?${q}` : ''}`, {
  headers: { Authorization: `Bearer ${token}` },
});
const body = await res.json();
console.log('status:', res.status, '| total:', body.total, '| cards returned:', body.cards?.length);
