import type { CalendarProgress } from '../../lib/player-cabinet-progress.mjs';

/** Presentational only; the caller determines personal or team scope. */
export default function PlayerCabinetProgress({progress,compact=false}:{progress:CalendarProgress;compact?:boolean}) {
  if (progress.total===0) return <p className="text-sm text-white/70">Сформованих матчів поки немає.</p>;
  return <div className={compact?"space-y-1":"space-y-2"}>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>Виконано календар: {progress.resolved}/{progress.total}</span>
      <strong>{progress.percent?.toLocaleString('uk-UA')}%</strong>
    </div>
    <div role="progressbar" aria-label="Виконання сформованого календаря" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.resolved} className="flex h-2 overflow-hidden rounded-full bg-white/10">
      <div className="bg-emerald-500" style={{width:`${progress.played/progress.total*100}%`}} />
      <div className="bg-gray-400" style={{width:`${progress.closed/progress.total*100}%`}} />
    </div>
    {!compact&&<p className="text-xs text-white/70">Підтверджено: {progress.played} · Закрито без гри: {progress.closed} · Заплановано: {progress.scheduled} · Інші статуси: {progress.other} · Не завершено: {progress.remaining}</p>}
  </div>;
}
