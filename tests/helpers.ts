import type { Db } from "@/db";
import { members } from "@/db/schema";

export async function join(db: Db, ...names: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    const [added] = await db.insert(members).values({ name }).returning({ id: members.id });
    ids.push(added!.id);
  }
  return ids;
}
