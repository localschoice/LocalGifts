/**
 * lib/supabasePaging.js
 *
 * Reads that must not stop at the API row limit. PostgREST cuts every response at its `max-rows` setting (1000 on Supabase) and says nothing
 * about it, so an unpaged select over a growing table quietly returns part of the data. Money calculations cannot use that.
 *
 * Keyset on `id`, not `.range()`: rows inserted during the read cannot shift a page and repeat or skip a row. The loop ends on an empty page,
 * not a short one, so a server limit below PAGE_SIZE still reads everything.
 */

const PAGE_SIZE = 1000;
// A uuid list in the URL: 200 ids is about 7.5 KB, well inside what the API accepts.
const IN_CHUNK_SIZE = 200;

/**
 * @param {() => object} buildQuery - returns a fresh, filtered select that includes `id`. Must not set its own order or limit: results come
 *   back in id order, so a caller that needs another order sorts afterwards.
 * @returns {Promise<object[]>} every matching row
 * @throws the first read error, so a failed page is never a short list
 */
export async function fetchAllRows(buildQuery) {
  const rows = [];
  let lastId = null;
  for (;;) {
    let query = buildQuery().order('id', { ascending: true }).limit(PAGE_SIZE);
    if (lastId !== null) query = query.gt('id', lastId);
    const { data, error } = await query;
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
    lastId = data[data.length - 1].id;
  }
}

/** fetchAllRows for `column IN (values)`, split so a long id list cannot outgrow the URL. */
export async function fetchAllRowsIn(column, values, buildQuery) {
  const unique = [...new Set(values)];
  const rows = [];
  for (let i = 0; i < unique.length; i += IN_CHUNK_SIZE) {
    const chunk = unique.slice(i, i + IN_CHUNK_SIZE);
    rows.push(...await fetchAllRows(() => buildQuery().in(column, chunk)));
  }
  return rows;
}
