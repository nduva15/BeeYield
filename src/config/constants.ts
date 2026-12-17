export const SUPER_ADMIN_EMAIL = import.meta.env.VITE_SUPER_ADMIN_EMAIL || 'timothynduva349@gmail.com';

export const CEBA_TRAINING_REPORT_AUTHORIZED_EMAILS: readonly string[] = [
  'timothynduva349@gmail.com',
  ...(SUPER_ADMIN_EMAIL ? [SUPER_ADMIN_EMAIL.toLowerCase()] : []),
];

export function canAccessCebaTrainingReports(email?: string | null): boolean {
  if (!email) return false;
  const norm = email.trim().toLowerCase();
  return CEBA_TRAINING_REPORT_AUTHORIZED_EMAILS.some((e) => e.toLowerCase() === norm);
}
