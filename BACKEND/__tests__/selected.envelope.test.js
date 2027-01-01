/**
 * Selected · Haarlem 30 · named envelope artwork for the invitation email (client, 1 Jan 2027): the generated envelope matches the
 * client's own files in size and layout, the 30 original businesses keep their files, a new or renamed business gets a generated
 * one, names the handwriting font cannot draw are refused.
 * Run: node --test __tests__/selected.envelope.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { envelopeJpeg, envelopeArtFor, missingLetters, letteringSvg } from '../lib/selected/envelopeArt.js';
import { invitationEmail } from '../lib/selected/invitationEmail.js';
import { bySlug } from '../lib/selected/render.js';

const own = (slug) => readFileSync(new URL(`../lib/selected/mail-art/${slug}.jpg`, import.meta.url));
const diff = async (a, b) => {
  const [x, y] = await Promise.all([sharp(a).raw().toBuffer(), sharp(b).raw().toBuffer()]);
  let d = 0; for (let i = 0; i < x.length; i += 1) d += Math.abs(x[i] - y[i]);
  return d / x.length;
};

test('generated envelope has the client format: 1120x686 JPEG', async () => {
  const m = await sharp(await envelopeJpeg('Café Brinkmann')).metadata();
  assert.equal(m.format, 'jpeg');
  assert.equal(m.width, 1120);
  assert.equal(m.height, 686);
});

test('generated envelopes match the client files for one-line and two-line names', async () => {
  for (const slug of ['09-olala-chocola', '10-mamaloves', '21-grietjes-bloemen-en-planten', '28-dierenspeciaalzaak-hoeben']) {
    const d = await diff(own(slug), await envelopeJpeg(bySlug.get(slug).business.name));
    assert.ok(d < 3.5, `${slug}: mean difference ${d.toFixed(2)}`);
  }
  // The right name is much closer to the client file than another name, so the check above means something.
  const right = await diff(own('09-olala-chocola'), await envelopeJpeg('Olala Chocola'));
  const wrong = await diff(own('09-olala-chocola'), await envelopeJpeg('Bakkerij Vink'));
  assert.ok(wrong > right * 1.5, `right ${right.toFixed(2)}, wrong ${wrong.toFixed(2)}`);
});

test('the 30 original businesses keep their own file; new or renamed ones get a generated envelope', async () => {
  const z = bySlug.get('09-olala-chocola');
  assert.equal(await envelopeArtFor(z), null);
  assert.equal(await envelopeArtFor(bySlug.get('01-toujours')), null);
  const renamed = { ...z, business: { ...z.business, name: 'Olala Chocolade' }, invitation: { ...z.invitation, name: 'Olala Chocolade' } };
  assert.ok(Buffer.isBuffer(await envelopeArtFor(renamed)));
  const added = { ...z, slug: '31-nieuwe-zaak', candidateId: 31, business: { ...z.business, name: 'Nieuwe Zaak' } };
  assert.ok(Buffer.isBuffer(await envelopeArtFor(added)));
});

test('the email uses the generated envelope when given', async () => {
  const z = bySlug.get('09-olala-chocola');
  const art = await envelopeJpeg('Nieuwe Zaak');
  const m = invitationEmail(z, { link: 'https://x.test/selected/abc', envelope: art });
  const photo = m.attachments.find((a) => a.cid.startsWith('envelope-'));
  assert.equal(photo.content, art);
  assert.equal(photo.contentType, 'image/jpeg');
  assert.ok(m.html.includes(`cid:${photo.cid}`));
  const plain = invitationEmail(z, { link: 'https://x.test/selected/abc' });
  assert.deepEqual(plain.attachments.find((a) => a.cid.startsWith('envelope-')).content, own('09-olala-chocola'));
});

test('names the handwriting cannot draw are refused; long names split over two lines', async () => {
  assert.deepEqual(missingLetters('Brasserie Dé Ville & Co'), []);
  assert.deepEqual(missingLetters('Sushi 日本'), ['日', '本']);
  await assert.rejects(envelopeJpeg('Sushi 日本'));
  await assert.rejects(envelopeJpeg(''));
  assert.equal((letteringSvg('Kort').match(/<path fill=/g) || []).length, 1);
  assert.ok(letteringSvg('Bakkerij De Gouden Krakeling').length > letteringSvg('Kort').length);
});
