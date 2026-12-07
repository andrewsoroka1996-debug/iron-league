/** Read-only consistency check for the current published Double Elimination snapshot. */
export function hasConsistentInterseasonAwards(t, awards) {
  if (!t || t.kind !== 'double_elimination' || !Array.isArray(awards)) return false;
  if (t.status === 'active') return t.champion_player_id === null && t.finalist_player_id === null && awards.length === 0;
  if (t.status !== 'completed' || awards.length !== 2 ||
      typeof t.champion_player_id !== 'string' || !t.champion_player_id ||
      typeof t.finalist_player_id !== 'string' || !t.finalist_player_id ||
      t.champion_player_id === t.finalist_player_id) return false;
  return awards.every(a => a && typeof a === 'object') &&
    awards.filter(a => a.award === 'champion' && a.player_id === t.champion_player_id).length === 1 &&
    awards.filter(a => a.award === 'finalist' && a.player_id === t.finalist_player_id).length === 1;
}
