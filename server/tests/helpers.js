import mongoose from 'mongoose';
/** Refuse cleanup unless explicitly pointed to a disposable test-only database. */
export function testUri(uri = process.env.TEST_MONGODB_URI) {
  if (!uri) throw new Error('TEST_MONGODB_URI is required (database name must end in _test).');
  const db = uri.split('?')[0].split('/').at(-1);
  if (!/^flowlab(?:_[a-z0-9]+)*_test$/.test(db))
    throw new Error('Refusing destructive test cleanup: database must be named flowlab*_test.');
  return uri;
}
export async function cleanDatabase() {
  const uri = testUri();
  if (mongoose.connection.name !== uri.split('?')[0].split('/').at(-1))
    throw new Error('Connected database differs from test database.');
  await mongoose.connection.dropDatabase();
}
