import 'dotenv/config';
import jwt from 'jsonwebtoken';

const token = jwt.sign({ sub: 'test-admin-id', role: 'admin', email: 'test@admin.local' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const res = await fetch('http://localhost:3001/api/admin/lg-cards', {
  headers: { Authorization: `Bearer ${token}` },
});
console.log('status:', res.status);
const body = await res.json();
console.log('body:', JSON.stringify(body, null, 2));
