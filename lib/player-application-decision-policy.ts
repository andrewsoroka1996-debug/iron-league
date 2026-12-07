/** Database errors are intentionally mapped without exposing private details. */
export function applicationWriteFailure(code: unknown): { status: number; error: string } {
  if (code === "PIL01") return { status: 429, error: "Не більше трьох заявок за 24 години. Спробуйте пізніше або зверніться до організатора." };
  if (code === "PIL02" || code === "23505") return { status: 409, error: "Заявка конфліктує з наявним профілем, прив’язкою або активною заявкою. Оновіть дані." };
  return { status: 503, error: "Не вдалося виконати операцію. Зверніться до організатора." };
}

export function confirmedApplicationDiscord(stored: unknown, current: unknown, expected: unknown): boolean {
  return typeof stored === "string" && /^\d{17,20}$/.test(stored) && stored === current && stored === expected;
}
