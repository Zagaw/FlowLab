import mongoose from 'mongoose';
import assert from 'node:assert/strict';
import { canonical, hash } from '@flowlab/domain';
const source = process.env.BACKUP_SOURCE_URI,
  target = process.env.RESTORE_MONGODB_URI;
const database = (uri) => uri?.split('?')[0].split('/').at(-1);
if (
  !source ||
  !target ||
  source === target ||
  ![source, target].every((uri) => /^flowlab(?:_[a-z0-9]+)*_test$/.test(database(uri)))
)
  throw new Error(
    'Restore verification requires two different, explicitly named flowlab*_test database URIs.',
  );
const a = await mongoose.createConnection(source).asPromise(),
  b = await mongoose.createConnection(target).asPromise();
try {
  const collections = (await a.db.listCollections().toArray()).filter(
    (c) => !c.name.startsWith('system.'),
  );
  let total = 0;
  for (const { name } of collections) {
    const left = await a.db.collection(name).find().sort({ _id: 1 }).toArray(),
      right = await b.db.collection(name).find().sort({ _id: 1 }).toArray();
    assert.equal(
      canonical(JSON.parse(JSON.stringify(left))),
      canonical(JSON.parse(JSON.stringify(right))),
      `${name} documents differ`,
    );
    const normalize = (indexes) =>
      indexes
        .map((i) => ({
          name: i.name,
          key: Object.entries(i.key),
          unique: i.unique ?? false,
          expireAfterSeconds: i.expireAfterSeconds ?? null,
          partialFilterExpression: i.partialFilterExpression ?? null,
        }))
        .sort((x, y) => x.name.localeCompare(y.name));
    assert.deepEqual(
      normalize(await a.db.collection(name).listIndexes().toArray()),
      normalize(await b.db.collection(name).listIndexes().toArray()),
      `${name} indexes differ`,
    );
    total += left.length;
    console.info(`${name}: ${left.length} documents and indexes match`);
  }
  for (const v of await b.db.collection('workflowversions').find().toArray())
    assert.equal(await hash(v.definition), v.snapshotHash, 'Restored snapshot hash mismatch');
  console.info(
    `Restore verified: ${collections.length} collections, ${total} documents; all snapshot hashes match.`,
  );
} finally {
  await a.close();
  await b.close();
}
