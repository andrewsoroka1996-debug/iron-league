export type Activity='active'|'reserve'|'inactive';
export type OrgStatus='active'|'suspended'|'archived';
export type OrganizationCommand=
 {op:'list'}|{op:'detail';orgId:string}|{op:'context';orgId:string;tournamentId:string}|
 {op:'create';slug:string;name:string;ownerDiscord:string;password:string}|
 {op:'status';orgId:string;revision:number;status:OrgStatus;password:string}|
 {op:'recovery_owner'|'revoke_owner';orgId:string;revision:number;targetDiscord:string;password:string}|
 {op:'settings';orgId:string;revision:number;name:string;ratingsEnabled:boolean}|
 {op:'roster_set';orgId:string;revision:number;playerId:string;activity:Activity}|
 {op:'roster_remove';orgId:string;revision:number;playerId:string}|
 {op:'role_set';orgId:string;revision:number;targetDiscord:string;revoked:boolean}|
 {op:'publish';orgId:string;configuration:unknown}|
 {op:'append';orgId:string;tournamentId:string;revision:number;sourceIds:string[];configuration:unknown};
export const ACTIVITIES:readonly Activity[];
export function orgEnabled(e:Readonly<Record<string,string|undefined>>):boolean;
export function orgPublishEnabled(e:Readonly<Record<string,string|undefined>>):boolean;
export function orgTechnicalEnabled(e:Readonly<Record<string,string|undefined>>):boolean;
export function parseOrganizationCommand(v:unknown):OrganizationCommand|null;
export function platformMutation(op:string):boolean;
export function balancedGroupSizes(count:number,groups:number):number[];
export function groupSizesValid(sizes:unknown,count:number):boolean;
