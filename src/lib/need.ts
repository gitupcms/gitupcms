/** The AI may answer `{"need": [...]}` instead of edits. Reading one file often shows which one is really needed, so it gets a few rounds. */
type Answer = { need?: unknown; edits?: unknown };

/** `give` reads the asked paths and asks again; it returns null when none of them can be given. */
export const answerWithFiles = async <A extends Answer>(first: A, give: (asked: unknown[]) => Promise<A | null>, rounds = 3): Promise<A> => {
  let answer = first;
  for (let i = 0; i < rounds && Array.isArray(answer.need) && !(Array.isArray(answer.edits) && answer.edits.length); i++) {
    const next = await give(answer.need);
    if (!next) break;
    answer = next;
  }
  return answer;
};
