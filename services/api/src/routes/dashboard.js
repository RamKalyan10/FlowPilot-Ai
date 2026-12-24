import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import {
  getWorkspaceDashboardMetrics,
  listNotifications,
  markNotificationRead,
} from '../repositories/dashboardRepo.js';
import { getMongoDb } from '../config/databases.js';

const router = Router();
router.use(requireAuth);

router.get('/metrics', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const metrics = await getWorkspaceDashboardMetrics(req.workspaceId);
    res.json({ metrics });
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const notifications = await listNotifications(req.workspaceId, req.user.id);
    res.json({ notifications });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/:notificationId/read', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    await markNotificationRead(req.workspaceId, req.user.id, req.params.notificationId);
    res.json({ read: true });
  } catch (err) {
    next(err);
  }
});

router.get('/templates', async (_req, res, next) => {
  try {
    const db = await getMongoDb();
    const templates = await db.collection('workflow_templates').find({}).limit(50).toArray();
    res.json({ templates });
  } catch (err) {
    next(err);
  }
});

export default router;
