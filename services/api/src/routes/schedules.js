import { Router } from 'express';
import { z } from 'zod';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import { listSchedules, createSchedule, updateSchedule, deleteSchedule } from '../repositories/scheduleRepo.js';

const router = Router();
router.use(requireAuth);

router.get('/', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const schedules = await listSchedules(req.workspaceId);
    res.json({ schedules });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const body = z
      .object({
        workflowId: z.string().uuid(),
        cronExpression: z.string().min(5).max(128),
        timezone: z.string().min(1).max(64).default('UTC'),
        nextFireAt: z.string().datetime().optional(),
      })
      .parse(req.body);
    const schedule = await createSchedule({
      workspaceId: req.workspaceId,
      workflowId: body.workflowId,
      cronExpression: body.cronExpression,
      timezone: body.timezone,
      nextFireAt: body.nextFireAt ? new Date(body.nextFireAt) : new Date(),
    });
    res.status(201).json({ schedule });
  } catch (err) {
    next(err);
  }
});

router.patch('/:scheduleId', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const body = z
      .object({
        cronExpression: z.string().min(5).max(128).optional(),
        timezone: z.string().min(1).max(64).optional(),
        enabled: z.boolean().optional(),
      })
      .parse(req.body);
    const schedule = await updateSchedule(req.workspaceId, req.params.scheduleId, body);
    if (!schedule) throw new AppError(ERROR_CODES.NOT_FOUND, 'Schedule not found', 404);
    res.json({ schedule });
  } catch (err) {
    next(err);
  }
});

router.delete('/:scheduleId', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    await deleteSchedule(req.workspaceId, req.params.scheduleId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
