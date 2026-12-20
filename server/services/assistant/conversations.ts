import type { Pool } from "pg";
import type { AssistantChatResult } from "./assistantService.js";

type Actor = { id: string; permissions: string[] };
type Summary = { id: string; title: string; revision: number };
type Turn = { question: string; answer: AssistantChatResult };
const scope = "owner_id=$1 AND ($2::boolean OR NOT requires_assets)";

export function conversations(pool: Pool, user: Actor) {
  const actor = [user.id, user.permissions.some(p => p === "lab_assets.read" || p === "lab_assets.write")];
  return {
    async list() {
      return (await pool.query<Summary>(`SELECT id,title,revision FROM assistant_conversations
        WHERE ${scope} ORDER BY updated_at DESC`, actor)).rows;
    },
    async read(id: string, recent = false) {
      const rows = (await pool.query<Turn & { revision: number }>(`
        SELECT t.question,t.answer,c.revision FROM assistant_conversations c
        JOIN assistant_turns t ON t.conversation_id=c.id
        WHERE ${scope} AND c.id=$3 ORDER BY t.revision DESC ${recent ? "LIMIT 3" : ""}`,
        [...actor,id])).rows;
      return rows.reverse();
    },
    async rename(id: string, title: string) {
      return (await pool.query(`UPDATE assistant_conversations SET title=$4 WHERE ${scope} AND id=$3`,
        [...actor,id,title])).rowCount;
    },
    async remove(id: string) {
      return (await pool.query(`DELETE FROM assistant_conversations WHERE ${scope} AND id=$3`,
        [...actor,id])).rowCount;
    },
    async save(question: string, result: AssistantChatResult, current?: { id: string; revision: number }) {
      const usesAssets = result.sources.some(s => s.kind === "equipment" || s.kind === "platform");
      const answer = { ...result, sources: result.sources.map(s => ({ ...s, excerpt: "" })) };
      const mutation = current
        ? `UPDATE assistant_conversations SET revision=revision+1,updated_at=now(),
             requires_assets=requires_assets OR $5 WHERE ${scope} AND id=$3 AND revision=$4`
        : "INSERT INTO assistant_conversations(owner_id,title,requires_assets) VALUES($1,left($2::text,36),$3)";
      const params = current ? [...actor,current.id,current.revision] : [user.id,question];
      const n = params.length;
      const saved = await pool.query<Summary>(`WITH changed AS (${mutation} RETURNING id,title,revision),
        inserted AS (INSERT INTO assistant_turns(conversation_id,revision,question,answer)
          SELECT id,revision,$${n+2},$${n+3}::jsonb FROM changed)
        SELECT * FROM changed`, [...params,usesAssets,question,JSON.stringify(answer)]);
      return saved.rows[0];
    },
  };
}
