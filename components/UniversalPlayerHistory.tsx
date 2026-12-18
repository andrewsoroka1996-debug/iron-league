import {catalogMode} from '../lib/universal-catalog.mjs';
import {readCatalog} from '../lib/universal-catalog-server';
import {HistoryContent,card} from './UniversalCatalogUI';
// Existing player profiles must survive any outage of the separately gated module.
export default async function UniversalPlayerHistory({playerId}:{playerId:string}){
 if(catalogMode(process.env)==='off')return null;
 try{
  const result=await readCatalog({op:'player',playerId,page:0});
  if(!result)return null;
  return <section className="mx-auto my-6 max-w-7xl px-4 sm:px-6"><div className={card+' space-y-4'}><h2 className="text-xl font-bold">Турніри організацій</h2>
  {result.mode==='preview'&&<p className="text-sm text-amber-300">Закритий перегляд власника платформи</p>}
  <HistoryContent view={result.view} compact/></div></section>;
 }catch{return null;}
}
