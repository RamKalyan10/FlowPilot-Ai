import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { updateUserProfile } from '../repositories/userRepo.js';
import { listUserWorkspaces } from '../repositories/workspaceRepo.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  res.json({ user: req.user });
});

const patchMeSchema = z.object({
  displayName: z.string().min(1).max(120).optional(),
  timezone: z.string().min(1).max(64).optional(),
  avatarUrl: z.string().url().nullable().optional(),
});

router.patch('/', async (req, res, next) => {
  try {
    const parsed = patchMeSchema.parse(req.body);
    const updated = await updateUserProfile(req.user.id, parsed);
    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/workspaces', async (req, res, next) => {
  try {
    const workspaces = await listUserWorkspaces(req.user.id);
    res.json({ workspaces });
  } catch (err) {
    next(err);
  }
});

export default router;
