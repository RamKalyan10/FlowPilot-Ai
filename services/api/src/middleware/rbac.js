import { AppError, ERROR_CODES, ROLE_HIERARCHY } from '@flowpilot/contracts';
import { getWorkspaceMembership } from '../repositories/workspaceRepo.js';

/**
 * Enforces workspace membership and minimum RBAC role on every workspace-scoped route.
 * Workspace ID is read from req.params.workspaceId, req.headers['x-workspace-id'], or req.query.workspaceId.
 */
export function requireWorkspaceRole(minRole = 'viewer') {
  return async (req, _res, next) => {
    try {
      const workspaceId =
        req.params.workspaceId ||
        req.headers['x-workspace-id'] ||
        req.query.workspaceId;

      if (!workspaceId) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Workspace ID is required', 400);
      }

      const membership = await getWorkspaceMembership(workspaceId, req.user.id);
      if (!membership || membership.status !== 'active') {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not have access to this workspace', 403);
      }

      const userLevel = ROLE_HIERARCHY[membership.role] || 0;
      const requiredLevel = ROLE_HIERARCHY[minRole] || 0;

      if (userLevel < requiredLevel) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          `This action requires at least "${minRole}" role in the workspace`,
          403
        );
      }

      req.workspaceId = workspaceId;
      req.workspaceRole = membership.role;
      next();
    } catch (err) {
      next(err);
    }
  };
}
