/** O apelido, ou o primeiro nome de quem não tem. */
export const shortName = (person: { name: string; nick: string | null }) => person.nick ?? firstName(person.name);
export const firstName = (name: string) => name.split(" ")[0]!;

/** "Ana", "Ana e Beto", "Ana, Beto e Caio". */
export function names(people: string[]): string {
  const short = people.map(firstName);
  return short.length < 2 ? (short[0] ?? "") : `${short.slice(0, -1).join(", ")} e ${short.at(-1)}`;
}
