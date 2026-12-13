import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { createIndexes } from '../models/index.js';
import { testUri } from '../../tests/helpers.js';
await mongoose.connect(testUri(), { autoIndex: false });
await createIndexes();
createApp({
  NODE_ENV: 'test',
  MONGODB_URI: testUri(),
  SESSION_SECRET: 'e2e-only-session-secret-at-least-32-characters',
  APP_ORIGIN: 'http://localhost:5173',
  TRUST_PROXY_HOPS: 0,
  LOG_LEVEL: 'silent',
  SIMULATION_MAX_STEPS: 500,
}).listen(5000);
