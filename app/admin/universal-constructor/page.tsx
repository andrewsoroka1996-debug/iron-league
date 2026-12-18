import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {requireAdminPage} from '../../../lib/admin-access-page-server';
import {adminAccessMode} from '../../../lib/admin-access-policy';
import {constructorPreviewEnabled,constructorPublicationEnabled} from '../../../lib/universal-constructor.mjs';
import {players} from '../../../data/players';
import {mergePlayerDirectory} from '../../../lib/player-directory';
import ConstructorEditor from './ConstructorEditor';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Конструктор турнірів — Iron League',robots:{index:false,follow:false}};
export default async function Page(){
  const local=constructorPreviewEnabled(process.env);
  const live=constructorPublicationEnabled(process.env)&&adminAccessMode(process.env)==='required';
  if(!local&&!live)notFound();
  if(live)await requireAdminPage(true,'/admin');
  // No production DB reads from local preview, even if .env.local points there.
  const approved=live?await (await import('../../../lib/dynamic-player-profiles-server')).listDynamicPlayers():[];
  const catalog=mergePlayerDirectory(players,approved).map(({id,nickname})=>({id,nickname}));
  return <ConstructorEditor catalog={catalog} live={live}/>;
}
