export type Switch = { path: string; field: string; title: string; onQuestion?: string; offQuestion?: string; isPaidOnly?: boolean };

export const SWITCHES = {
  likes: { path: "likes", field: "likes", title: "likes" },
  comments: { path: "comments", field: "comments", title: "comments" },
  just_me: {
    path: "just-me",
    field: "just_me",
    title: "Just me",
    onQuestion: "Stop guests adding photos? Only you could add them.",
  },
  approval: {
    path: "approval",
    field: "approval",
    title: "photo approval",
    isPaidOnly: true,
    offQuestion: "Stop approving photos first? Guests would see new photos straight away.",
  },
  flag_photos: {
    path: "flag-photos",
    field: "flag_photos",
    title: "the AI photo check",
    isPaidOnly: true,
    offQuestion: "Stop checking new photos? Inappropriate ones would no longer be hidden.",
  },
  faces: { path: "faces", field: "faces", title: "Photos I’m in" },
  invite_only: {
    path: "invite-only",
    field: "invite_only",
    title: "invite-only",
    isPaidOnly: true,
    onQuestion: "Make this event invite-only? Only guests you invite by email will get in, each through their own link. The shared link and QR code will just ask for an email.",
    offQuestion: "Open this event up? Anyone with the link could get in.",
  },
  photo_map: {
    path: "photo-map",
    field: "photo_map",
    title: "saving photo locations",
    isPaidOnly: true,
    onQuestion: "Save where new photos were taken? Guests are told before they upload.",
    offQuestion: "Stop saving where new photos were taken?",
  },
} satisfies Record<string, Switch>;

type SwitchName = keyof typeof SWITCHES;

const ALWAYS: SwitchName[] = ["likes", "comments", "just_me", "approval", "flag_photos", "faces", "invite_only"];

// Photo locations only exist while their site flag is on.
export function switchNames(hasPhotoLocations: boolean): SwitchName[] {
  return hasPhotoLocations ? [...ALWAYS, "photo_map"] : ALWAYS;
}
