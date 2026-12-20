import path from 'node:path';

export type Role = 'superadmin' | 'plantadmin' | 'lm' | 'lv' | 'np' | 'ub' | 'lmt' | 'user4' | 'qasft';

export const ROLES: Record<Role, { envPrefix: string; label: string }> = {
  superadmin: { envPrefix: 'E2E_SUPERADMIN', label: 'Super Admin' },
  plantadmin: { envPrefix: 'E2E_PLANTADMIN', label: 'Plant Admin' },
  lm: { envPrefix: 'E2E_LM', label: 'LM' },
  lv: { envPrefix: 'E2E_LV', label: 'LV (Access Manager view only)' },
  np: { envPrefix: 'E2E_NP', label: 'NP (no Access Manager)' },
  ub: { envPrefix: 'E2E_UB', label: 'U-B (non-admin, holds its own Access ID)' },
  lmt: { envPrefix: 'E2E_LMT', label: 'LM-T (test editaccess user on ACC-0038)' },
  user4: { envPrefix: 'E2E_USER4', label: 'User 4' },
  qasft: { envPrefix: 'E2E_QASFT', label: 'QA Sft User (Shifts permission, ACC-0038 = line L8 only)' },
};

export const AUTH_DIR = path.join(__dirname, '..', '.auth');

export const storageFile = (role: Role) => path.join(AUTH_DIR, `${role}.json`);

export function credentialsFor(role: Role): { user: string; pass: string } | null {
  const { envPrefix } = ROLES[role];
  const user = process.env[`${envPrefix}_USER`];
  const pass = process.env[`${envPrefix}_PASS`];
  return user && pass ? { user, pass } : null;
}
