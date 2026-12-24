import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import {
  createWorkspace,
  getWorkspaceById,
  updateWorkspace,
  listWorkspaceMembers,
  addWorkspaceMemberByEmail,
  updateWorkspaceMemberRole,
  removeWorkspaceMember,
} from '../repositories/workspaceRepo.js';

const router = Router();
router.use(requireAuth);

const createWorkspaceSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().regex(/^[a-z0-9-]+$/).min(2).max(120).optional(),
  settings: z.record(z.any()).optional(),
});

router.post('/', async (req, res, next) => {
  try {
    const body = createWorkspaceSchema.parse(req.body);
    const slug =
      body.slug ||
      `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
    const workspace = await createWorkspace({
      name: body.name,
      slug,
      ownerUserId: req.user.id,
      settings: body.settings,
    });
    res.status(201).json({ workspace });
  } catch (err) {
    next(err);
  }
});

router.get('/:workspaceId', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const workspace = await getWorkspaceById(req.workspaceId);
    if (!workspace) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workspace not found', 404);
    res.json({ workspace, role: req.workspaceRole });
  } catch (err) {
    next(err);
  }
});

router.patch('/:workspaceId', requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    const body = z
      .object({
        name: z.string().min(2).max(120).optional(),
        settings: z.record(z.any()).optional(),
      })
      .parse(req.body);
    const workspace = await updateWorkspace(req.workspaceId, body);
    res.json({ workspace });
  } catch (err) {
    next(err);
  }
});

router.get('/:workspaceId/members', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const members = await listWorkspaceMembers(req.workspaceId);
    res.json({ members });
  } catch (err) {
    next(err);
  }
});

router.post('/:workspaceId/members', requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    const body = z
      .object({
        email: z.string().email(),
        role: z.enum(['admin', 'editor', 'viewer']),
      })
      .parse(req.body);
    const memberId = await addWorkspaceMemberByEmail(req.workspaceId, {
      ...body,
      invitedBy: req.user.id,
    });
    if (!memberId) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'No FlowPilot user found with that email address', 404);
    }
    const members = await listWorkspaceMembers(req.workspaceId);
    res.status(201).json({ members });
  } catch (err) {
    next(err);
  }
});

router.patch('/:workspaceId/members/:memberId', requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    const { role } = z.object({ role: z.enum(['admin', 'editor', 'viewer']) }).parse(req.body);
    await updateWorkspaceMemberRole(req.workspaceId, req.params.memberId, role);
    const members = await listWorkspaceMembers(req.workspaceId);
    res.json({ members });
  } catch (err) {
    next(err);
  }
});

router.delete('/:workspaceId/members/:memberId', requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    await removeWorkspaceMember(req.workspaceId, req.params.memberId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
