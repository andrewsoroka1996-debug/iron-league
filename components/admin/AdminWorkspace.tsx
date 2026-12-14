import 'server-only';
import type { ReactNode } from 'react';
import { resultV2Enabled } from '../../lib/player-result-v2-gate';
import { interseasonWriteEnabled } from '../../lib/interseason-write-gate.mjs';
import { interseasonResultsEnabled } from '../../lib/interseason-result-contract.mjs';
import { playerAccountsEnabled } from '../../lib/player-account-access-policy';
import AdminWorkspaceClient from './AdminWorkspaceClient';
import { adminNavigation, type AdminSection } from './admin-navigation';
import './admin-workspace.css';

/** Presentation only. Mount only after the page's existing authorization checks. */
export default function AdminWorkspace({ current, children }: { current: AdminSection; children: ReactNode }) {
  const navigation = adminNavigation({
    results: resultV2Enabled(process.env),
    draw: interseasonWriteEnabled(process.env),
    interseason: interseasonResultsEnabled(process.env),
    accounts: process.env.NEXT_PUBLIC_PLAYER_ACCOUNT_LINKS_ADMIN_MENU === 'true' && playerAccountsEnabled(process.env.PLAYER_ACCOUNTS_ENABLED),
  });
  return <AdminWorkspaceClient current={current} navigation={navigation}>{children}</AdminWorkspaceClient>;
}
