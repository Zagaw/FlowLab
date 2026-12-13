import { fail } from './errors.js';
/** Bounded, validated keyset pagination. Cursors cannot specify query operators or sort. */
export async function page(Model, filter, query, sortField = 'createdAt', projection = '') {
  if (query.limit !== undefined && !/^\d+$/.test(query.limit))
    fail(400, 'INVALID_PAGINATION', 'Invalid limit.');
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (limit < 1 || limit > 100) fail(400, 'INVALID_PAGINATION', 'Limit must be from 1 to 100.');
  if (query.cursor) {
    if (
      typeof query.cursor !== 'string' ||
      query.cursor.length > 300 ||
      !/^[A-Za-z0-9_-]+$/.test(query.cursor)
    )
      fail(400, 'INVALID_CURSOR', 'Invalid pagination cursor.');
    let c;
    try {
      c = JSON.parse(Buffer.from(query.cursor, 'base64url').toString());
    } catch {
      fail(400, 'INVALID_CURSOR', 'Invalid pagination cursor.');
    }
    if (
      !c ||
      Object.keys(c).sort().join(',') !== 'id,time' ||
      typeof c.time !== 'string' ||
      !/^\d{4}-\d\d-\d\dT/.test(c.time) ||
      !Number.isFinite(Date.parse(c.time)) ||
      !/^[a-f\d]{24}$/i.test(c.id)
    )
      fail(400, 'INVALID_CURSOR', 'Invalid pagination cursor.');
    filter = {
      ...filter,
      $or: [
        { [sortField]: { $lt: new Date(c.time) } },
        { [sortField]: new Date(c.time), _id: { $lt: c.id } },
      ],
    };
  }
  const rows = await Model.find(filter)
    .select(projection)
    .sort({ [sortField]: -1, _id: -1 })
    .limit(limit + 1)
    .lean();
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit),
    last = items.at(-1);
  return {
    items,
    nextCursor: hasMore
      ? Buffer.from(
          JSON.stringify({ time: last[sortField].toISOString(), id: String(last._id) }),
        ).toString('base64url')
      : null,
  };
}
