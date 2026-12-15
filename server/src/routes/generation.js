import { Router } from 'express';
import { z } from 'zod';
import { parse } from '@flowlab/domain';
import { createGenerationService } from '../services/generation.js';
import { fail } from '../middleware/errors.js';

export function generationRoutes(config, dependencies) {
  const router = Router(),
    service = createGenerationService(config, dependencies);
  router.use((req, _res, next) => {
    if (!req.session.userId) fail(401, 'AUTH_REQUIRED', 'Please sign in.');
    next();
  });
  router.get('/status', async (req, res) => res.ok(await service.status(req.session.userId)));
  router.post('/', async (req, res) => {
    const key = parse(z.string().uuid(), req.get('Idempotency-Key'));
    res.ok(await service.generate(req.session.userId, req.body, key));
  });
  return router;
}
