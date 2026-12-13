import { it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { testUri, cleanDatabase } from './helpers.js';
import { User, Workflow, Scenario, Version, createIndexes } from '../src/models/index.js';
import { blankDefinition } from '@flowlab/domain/fixtures';
it('CLI seed requires an existing owner and is idempotent without touching unrelated work', async () => {
  const uri = testUri();
  await mongoose.connect(uri, { autoIndex: false });
  await cleanDatabase();
  await createIndexes();
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    MONGODB_URI: uri,
    SESSION_SECRET: randomUUID() + randomUUID(),
    APP_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
  };
  const seed = (email, overrides = {}) =>
    spawnSync(process.execPath, ['server/src/scripts/seed.js', email], {
      env: { ...env, ...overrides },
      encoding: 'utf8',
      timeout: 15000,
      windowsHide: true,
    });
  try {
    expect(seed('missing@example.com').status).not.toBe(0);
    expect(await User.countDocuments()).toBe(0);
    const owner = await User.create({
      name: 'Seed owner',
      email: 'seed@example.com',
      passwordHash: 'test-fixture-never-used-for-login',
    });
    const unrelated = await Workflow.create({
      ownerId: owner._id,
      definition: blankDefinition('Keep my draft'),
    });
    expect(seed(owner.email).status).toBe(0);
    expect(seed(owner.email).status).toBe(0);
    expect(await Workflow.countDocuments()).toBe(4);
    expect(await Scenario.countDocuments()).toBe(9);
    expect(await Version.countDocuments()).toBe(3);
    expect((await Workflow.findById(unrelated._id)).definition.name).toBe('Keep my draft');
    const blocked = seed(owner.email, {
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://flowlab.example',
      ALLOW_PRODUCTION_SEED: '',
    });
    expect(blocked.status).not.toBe(0);
    expect(blocked.stderr).toContain('Production seed requires explicit');
  } finally {
    await cleanDatabase();
    await mongoose.disconnect();
  }
}, 60000);
