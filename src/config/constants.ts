export const SOLE_ADMIN_EMAIL = (
  import.meta.env.VITE_SUPER_ADMIN_EMAIL || 'timothynduva349@gmail.com'
).trim().toLowerCase();

export const SUPER_ADMIN_EMAIL = SOLE_ADMIN_EMAIL;

/** Non-obvious private admin portal path (configurable via VITE_PRIVATE_ADMIN_PATH). */
export const PRIVATE_ADMIN_PATH = (
  import.meta.env.VITE_PRIVATE_ADMIN_PATH || '/ops-kibwezi-9f4a2c'
).trim().replace(/\/+$/, '');

export const CEBA_TRAINING_REPORT_AUTHORIZED_EMAILS: readonly string[] = [
  SOLE_ADMIN_EMAIL,
];

export function isSoleAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === SOLE_ADMIN_EMAIL;
}

export function canAccessCebaTrainingReports(email?: string | null): boolean {
  return isSoleAdminEmail(email);
}
