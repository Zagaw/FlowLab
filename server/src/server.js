import mongoose from 'mongoose';
import { readConfig } from './config/index.js';
import { createApp } from './app.js';
const config = readConfig();
mongoose.set('bufferCommands', false);
await mongoose.connect(config.MONGODB_URI, { autoIndex: false, serverSelectionTimeoutMS: 5000 });
const app = createApp(config);
const server = app.listen(config.PORT, () =>
  console.info(`FlowLab API listening on port ${config.PORT}`),
);
async function shutdown() {
  const force = setTimeout(() => process.exit(1), 10000);
  force.unref();
  server.close(async () => {
    await app.locals.closeSessionStore();
    await mongoose.disconnect();
    clearTimeout(force);
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
