import { CHECK_CIRCLE_ICON, COMMENT_ICON, DELETE_ICON, EXTEND_ICON, LOCK_ICON, NOTE_ICON, PERSON_ICON, UNLINK_ICON } from "../../icons";
import { formatEventDates } from "../../core/html";
import type { OwnedEvent } from "../../core/host-session";
import type { HostEventPageParts, HostEventPageSpots } from "../../core/feature";
import type { Setting } from "../../core/setting";
import { canExtend, hasPaidFeatures } from "../../core/event";
import { EXTENSION_DAYS, PAID_KEPT_DAYS } from "../../core/kept-days";

const onOff = (isOn: boolean) => (isOn ? "On" : "Off");

function joinValue(event: OwnedEvent): string {
  if (event.invite_only) return "Invite-only";
  if (event.protected) return "Password";
  return "Link";
}

function likesAndCommentsValue(event: OwnedEvent): string {
  const hasLikes = event.likes_enabled === 1;
  const hasComments = event.comments_enabled === 1;
  if (hasLikes && hasComments) return "On";
  if (hasLikes) return "Likes only";
  return hasComments ? "Comments only" : "Off";
}

function welcomeSetting(event: OwnedEvent): Setting {
  const hasNote = event.welcome_note !== null && event.welcome_note !== "";
  return {
    sheet: "welcome-sheet",
    icon: NOTE_ICON,
    title: "Welcome note",
    hint: "Your message and cover photo at the top of the guest page.",
    value: hasNote ? "Added" : "None",
    edit: hasNote ? { in: "part", covers: "#welcome", label: "Edit the welcome note" } : { in: "gap", title: "Add a welcome note", hint: "Guests read it before the photos." },
  };
}

const EXTEND: Setting = {
  sheet: "extend-sheet",
  icon: EXTEND_ICON,
  title: `Extend by ${EXTENSION_DAYS} days`,
  hint: "Keep the photos online for longer.",
  value: "Once",
  edit: { in: "more", group: "event" },
};

const KEEP_LONGER: Setting = {
  sheet: "upgrade-sheet",
  icon: EXTEND_ICON,
  title: "Keep photos longer",
  hint: `A paid event is kept for ${PAID_KEPT_DAYS} days after its last day, and you can extend it once.`,
  value: null,
  id: "keep-longer",
  isPaidOnly: true,
  edit: { in: "more", group: "event" },
};

const PAID_CONTROLS: Setting = {
  sheet: "upgrade-sheet",
  icon: LOCK_ICON,
  title: "Approval, password, invite-only and reveal",
  hint: "Choose who gets in and what they see.",
  value: null,
  id: "paid-host-controls",
  isPaidOnly: true,
  edit: { in: "more", group: "join" },
};

function keptSetting(event: OwnedEvent): Setting | null {
  if (event.extended) return null;
  return canExtend(event) ? EXTEND : KEEP_LONGER;
}

function detailsSetting(event: OwnedEvent): Setting {
  return {
    sheet: "details-sheet",
    icon: EXTEND_ICON,
    title: "Name and date",
    hint: "Shown at the top of the guest page.",
    value: formatEventDates(event),
    edit: { in: "part", covers: "#top", outlines: "h1, #dateline, .photo-count", label: "Edit name and date" },
  };
}

function joinSetting(event: OwnedEvent): Setting {
  return {
    sheet: "join-sheet",
    icon: LOCK_ICON,
    title: "Who can join",
    hint: "Let in anyone with the link, or ask for a password or an invite.",
    value: joinValue(event),
    edit: { in: "more", group: "join" },
  };
}

function approvalSetting(event: OwnedEvent): Setting {
  const isOn = event.approval_required === 1;
  const words = { title: "Approve photos first", hint: "Hide new photos from other guests until you approve them." };
  return {
    ...words,
    sheet: "approval-sheet",
    icon: CHECK_CIRCLE_ICON,
    value: onOff(isOn),
    edit: { in: "more", group: "guests", switches: [{ ...words, path: "approval", field: "approval", isOn }] },
  };
}

function reactionsSetting(event: OwnedEvent): Setting {
  return {
    sheet: "reactions-sheet",
    icon: COMMENT_ICON,
    title: "Likes and comments",
    hint: "Let guests like photos and comment on them.",
    value: likesAndCommentsValue(event),
    edit: {
      in: "more",
      group: "guests",
      switches: [
        { path: "likes", field: "likes", title: "Likes", hint: "Let guests like photos.", isOn: event.likes_enabled === 1 },
        { path: "comments", field: "comments", title: "Comments", hint: "Let guests comment on photos.", isOn: event.comments_enabled === 1 },
      ],
    },
  };
}

function justMeSetting(event: OwnedEvent): Setting {
  const isOn = event.just_me === 1;
  const words = { title: "Just me", hint: "Stop guests adding photos. They can still see and download them." };
  return { ...words, sheet: "just-me-sheet", icon: PERSON_ICON, value: onOff(isOn), edit: { in: "more", group: "join", switches: [{ ...words, path: "just-me", field: "just_me", isOn }] } };
}

const DANGER: Setting[] = [
  {
    sheet: "revoke-sheet",
    icon: UNLINK_ICON,
    title: "Revoke link",
    hint: "Stop the current link and QR code working, and get new ones.",
    value: "",
    isDestructive: true,
    edit: { in: "more", group: "event" },
  },
  { sheet: "delete-event-sheet", icon: DELETE_ICON, title: "Delete event", hint: "Delete every photo for good.", value: "", isDestructive: true, edit: { in: "more", group: "event" } },
];

export type EventSettings = { look: Setting[]; settings: Setting[]; danger: Setting[] };

export function eventSettings(event: OwnedEvent, parts: HostEventPageParts[], spots: HostEventPageSpots[]): EventSettings {
  const hasHostControls = hasPaidFeatures(event.plan);
  const canApprove = hasHostControls && event.just_me !== 1;
  const settings = [
    detailsSetting(event),
    keptSetting(event),
    hasHostControls ? joinSetting(event) : null,
    ...parts.map((part) => part.settingAfterJoin?.(event)),
    canApprove ? approvalSetting(event) : null,
    hasHostControls ? null : PAID_CONTROLS,
    ...parts.map((part) => part.settingBeforeJustMe?.(event)),
    reactionsSetting(event),
    justMeSetting(event),
  ];
  const look = [welcomeSetting(event), ...spots.map((spot) => spot.settingAfterWelcome)];
  return { look: look.filter((setting) => setting != null), settings: settings.filter((setting) => setting != null), danger: DANGER };
}
