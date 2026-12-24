import { Router } from 'express';
import { z } from 'zod';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import { listApprovals, getApprovalById, resolveApproval } from '../repositories/approvalRepo.js';

const router = Router();
router.use(requireAuth);

router.get('/', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const approvals = await listApprovals(req.workspaceId, { status: req.query.status });
    res.json({ approvals });
  } catch (err) {
    next(err);
  }
});

router.get('/:approvalId', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const approval = await getApprovalById(req.workspaceId, req.params.approvalId);
    if (!approval) throw new AppError(ERROR_CODES.NOT_FOUND, 'Approval not found', 404);
    res.json({ approval });
  } catch (err) {
    next(err);
  }
});

router.post('/:approvalId/approve', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const { comment } = z.object({ comment: z.string().max(1000).optional() }).parse(req.body || {});
    const approval = await resolveApproval({
      workspaceId: req.workspaceId,
      approvalId: req.params.approvalId,
      decision: 'approved',
      reviewedBy: req.user.id,
      comment,
    });
    if (!approval) throw new AppError(ERROR_CODES.CONFLICT, 'Approval is not pending or not found', 409);
    res.json({ approval });
  } catch (err) {
    next(err);
  }
});

router.post('/:approvalId/reject', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const { comment } = z.object({ comment: z.string().max(1000).optional() }).parse(req.body || {});
    const approval = await resolveApproval({
      workspaceId: req.workspaceId,
      approvalId: req.params.approvalId,
      decision: 'rejected',
      reviewedBy: req.user.id,
      comment,
    });
    if (!approval) throw new AppError(ERROR_CODES.CONFLICT, 'Approval is not pending or not found', 409);
    res.json({ approval });
  } catch (err) {
    next(err);
  }
});

export default router;
