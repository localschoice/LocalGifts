/**
 * Test helper: uploads a video the way the app does (LocalGifts 1.0 section 7) - ask the API for a signed link, send the bytes straight to
 * storage, then ask the API to validate. Returns { status, body } shaped like a direct API answer so a test can assert on it.
 * `intentId` is the authorisation (the id of an open checkout intent), like the browser sends.
 */
export async function uploadVideoViaApi({ api, intentId, bytes, contentType = 'video/mp4' }) {
  const post = async (path, payload) => {
    const res = await fetch(`${api}/api/lg/video-upload/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const start = await post('start', { intent_id: intentId, content_type: contentType, size_bytes: bytes.length });
  if (start.status !== 200) return start;

  const form = new FormData();
  form.append('cacheControl', '3600');
  form.append('', new Blob([bytes], { type: contentType }));
  const put = await fetch(start.body.upload_url, { method: 'PUT', body: form, headers: { 'x-upsert': 'false' } });
  if (!put.ok) return { status: 502, body: { error: 'upload_failed', detail: await put.text() } };

  const done = await post('complete', { intent_id: intentId, asset_id: start.body.asset_id });
  if (done.status !== 200) return { status: done.status, body: { ...done.body, asset_id: start.body.asset_id } };
  return { status: 200, body: { ...done.body, validated: true, asset_id: start.body.asset_id } };
}
