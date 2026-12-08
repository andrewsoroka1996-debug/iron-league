// Process-local resource protection; not a distributed rate limit or a usage quota.
// Reserve before reading the body. No waiting queue, timer, or persistent counters.
export function createImageAdmission(maxActive=2) {
  if (!Number.isSafeInteger(maxActive) || maxActive<1 || maxActive>8) throw new Error('Invalid admission capacity');
  const active=new Set();
  return userId=>{
    if (typeof userId!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(userId) || userId.length!==36 || active.has(userId) || active.size>=maxActive) return null;
    active.add(userId);
    let released=false;
    return ()=>{if(!released){released=true;active.delete(userId);}};
  };
}
export const acquirePlayerImageRequest=createImageAdmission();
