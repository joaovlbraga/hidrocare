/**
 * Returns true if the given role has privileged (ADMIN or DEVELOPER) access.
 *
 * Mirrors the backend bypass in assert_can_create_at / assert_can_edit
 * (backend/app/services/record_permissions.py). If privileged roles ever
 * change on the backend, this list must be updated in sync.
 */
export function isPrivilegedRole(role?: string): boolean {
  return role === "ADMIN" || role === "DEVELOPER";
}
