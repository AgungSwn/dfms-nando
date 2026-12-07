import { cookies } from 'next/headers';
import { ROLES, DEFAULT_ROLE } from './roles';

export const ROLE_COOKIE = 'dfms_role';

export async function getRole() {
  const store = await cookies();
  const value = store.get(ROLE_COOKIE)?.value;
  return value && ROLES[value] ? value : DEFAULT_ROLE;
}
