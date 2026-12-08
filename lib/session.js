import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ROLES } from './roles';
import { DEFAULT_THEME, isTheme } from './themes';
import { requireUser } from './auth';

export const THEME_COOKIE = 'kl_theme';

// Peran pengguna yang sedang masuk (dari company_members).
export async function getRole() {
  const user = await requireUser();
  if (!ROLES[user.role]) redirect('/login');
  return user.role;
}

export async function getTheme() {
  const store = await cookies();
  const value = store.get(THEME_COOKIE)?.value;
  return isTheme(value) ? value : DEFAULT_THEME;
}
