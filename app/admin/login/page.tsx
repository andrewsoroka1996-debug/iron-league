import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { adminAccessMode } from '../../../lib/admin-access-policy';
import { adminPageState } from '../../../lib/admin-access-page-server';
import { parseAdminReturnPath } from '../../../lib/admin-login-return';
import PublicDiscordLogin from '../../auth/discord/PublicDiscordLogin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const metadata: Metadata = { title: 'Вхід до адмін-панелі', robots: { index: false, follow: false } };

export default async function AdminLoginPage({ searchParams }: {
  searchParams: Promise<{ next?: string | string[]; oauth?: string | string[] }>;
}) {
  if (adminAccessMode(process.env) !== 'required') notFound();
  const params = await searchParams;
  const target = parseAdminReturnPath(params.next) ?? '/admin';
  const state = await adminPageState(true);
  if (state === 'blocked') notFound();
  if (state === 'allowed') redirect(target);
  return <PublicDiscordLogin adminReturnTo={target} adminState={state} />;
}
