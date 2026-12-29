import type { Db } from "@/db";
import { addMember } from "@/lib/members";

export async function join(db: Db, ...names: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    const added = await addMember(db, name);
    if (!added.ok) throw new Error(added.error);
    ids.push(added.value.id);
  }
  return ids;
}
