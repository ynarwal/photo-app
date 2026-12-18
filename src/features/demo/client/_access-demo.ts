export type Way = "link" | "password" | "invite";

const NEWS: Record<Way, string> = {
  link: "The guest gets in. A stranger who guesses at a link sees “Link not working”.",
  password: "The guest gets in with the link and the password. A stranger who only has the link is asked for the password.",
  invite: "The guest gets in with their own link. A stranger who only has the event’s link is asked for an invited email address.",
};

export function parseWay(value: string): Way {
  if (value === "password" || value === "invite") return value;
  return "link";
}

export function accessNews(way: Way): string {
  return NEWS[way];
}
