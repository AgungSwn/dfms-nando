import { cookies } from 'next/headers';
import { ROLES, DEFAULT_ROLE } from './roles';
import { DEFAULT_THEME, isTheme } from './themes';

export const ROLE_COOKIE = 'dfms_role';
export const THEME_COOKIE = 'kl_theme';

export async function getRole() {
  const store = await cookies();
  const value = store.get(ROLE_COOKIE)?.value;
  return value && ROLES[value] ? value : DEFAULT_ROLE;
}

export async function getTheme() {
  const store = await cookies();
  const value = store.get(THEME_COOKIE)?.value;
  return isTheme(value) ? value : DEFAULT_THEME;
}
