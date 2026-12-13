import mongoose from 'mongoose';
import { readConfig } from '../config/index.js';
import { createIndexes } from '../models/index.js';
const c = readConfig();
await mongoose.connect(c.MONGODB_URI, { autoIndex: false });
try {
  await createIndexes();
  console.info('FlowLab indexes created.');
} finally {
  await mongoose.disconnect();
}
