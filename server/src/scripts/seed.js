import mongoose from 'mongoose';
import { hash, validateWorkflow, VALIDATOR_VERSION } from '@flowlab/domain';
import { templates, missingRejection, diagnosticScenario } from '@flowlab/domain/fixtures';
import { readConfig } from '../config/index.js';
import { User, Workflow, Scenario, Version, createIndexes } from '../models/index.js';
const c = readConfig();
if (c.NODE_ENV === 'production' && process.env.ALLOW_PRODUCTION_SEED !== 'yes')
  throw new Error('Production seed requires explicit ALLOW_PRODUCTION_SEED=yes.');
const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error('Usage: npm run seed:demo -- existing-owner@example.com');
await mongoose.connect(c.MONGODB_URI, { autoIndex: false });
try {
  await createIndexes();
  const owner = await User.findOne({ email });
  if (!owner) throw new Error('Target owner must already exist.');
  for (const [key, t] of Object.entries({
    ...templates,
    'purchase-diagnostic': { definition: missingRejection, scenarios: [diagnosticScenario] },
  })) {
    const existing = await Workflow.findOne({ ownerId: owner._id, seedKey: key });
    if (existing) {
      console.info(`Already seeded: ${key}`);
      continue;
    }
    const w = await Workflow.create({ ownerId: owner._id, definition: t.definition, seedKey: key });
    await Scenario.insertMany(
      t.scenarios.map((s) => ({ ...s, ownerId: owner._id, workflowId: w._id })),
    );
    await Version.create({
      ownerId: owner._id,
      workflowId: w._id,
      sourceDraftRevision: 1,
      definition: t.definition,
      snapshotHash: await hash(t.definition),
      validationReport: validateWorkflow(t.definition),
      validatorVersion: VALIDATOR_VERSION,
    });
    console.info(`Seeded ${key}`);
  }
} finally {
  await mongoose.disconnect();
}
