import { z } from 'zod';
export function readConfig(env = process.env) {
  const schema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    MONGODB_URI: z.string().startsWith('mongodb'),
    SESSION_SECRET: z.string().min(32),
    APP_ORIGIN: z.string().url(),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    LOG_LEVEL: z.string().default('info'),
    SIMULATION_MAX_STEPS: z.coerce.number().int().min(1).max(500).default(500),
  });
  const parsed = schema.safeParse(env);
  if (!parsed.success)
    throw new Error(
      `Invalid server environment: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  const c = parsed.data;
  if (
    c.NODE_ENV === 'production' &&
    (c.SESSION_SECRET.includes('replace_') || !c.APP_ORIGIN.startsWith('https://'))
  )
    throw new Error('Production requires a real SESSION_SECRET and an HTTPS APP_ORIGIN.');
  return c;
}
