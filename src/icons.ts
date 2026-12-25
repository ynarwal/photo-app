import type { SafeHtml } from "./core/html";

// Inline SVG icons for the pages. Each one is defined here once, from literal shapes only.
function icon(shapes: string, strokeWidth = 2, className = ""): SafeHtml {
  const classAttr = className ? ` class="${className}"` : "";
  return `<svg${classAttr} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>` as SafeHtml;
}

export const BACK_ICON = icon('<path d="M15 5l-7 7 7 7"/>');
export const SETTINGS_ICON = icon('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>');
export const COPY_ICON = icon('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>');
export const SHARE_ICON = icon('<path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>');
export const PRINT_ICON = icon('<path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7"/>');
export const CARDS_ICON = icon('<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>');
export const SLIDESHOW_ICON = icon('<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M10 8.5v5l4-2.5z"/><path d="M8 22h8"/>');
export const CAMERA_ICON = icon('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>');
export const CAMERA_PLUS_ICON = icon('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><path d="M12 10.5v6M9 13.5h6"/>');
export const QR_ICON = icon('<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h3v3h-3zM20 14v6h-3"/>');
export const CHEVRON_ICON = icon('<path d="M9 5l7 7-7 7"/>', 2, "chevron");
export const LOCK_ICON = icon('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');
export const LINK_ICON = icon('<path d="M9 15l6-6M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2"/>');
export const MAIL_ICON = icon('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M4 8l8 6 8-6"/>');
export const CLOCK_ICON = icon('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>');
export const CHECK_ICON = icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 2.5);
export const CHECK_CIRCLE_ICON = icon('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>');
export const FACE_ICON = icon('<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/><path d="M8.5 15c1 1 2.2 1.5 3.5 1.5s2.5-.5 3.5-1.5"/>');
export const PERSON_ICON = icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6"/>');
export const NOTE_ICON = icon('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>');
export const TARGET_ICON = icon('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>');
export const UNLINK_ICON = icon('<path d="M9 7H7a5 5 0 0 0 0 10h2M15 7h2a5 5 0 0 1 3.5 8.5M4 4l16 16"/>');
export const EXTEND_ICON = icon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>');
export const PEN_ICON = icon('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>');
export const MIC_ICON = icon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>');
export const DELETE_ICON = icon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>');
export const PIN_ICON = icon('<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>');
export const FLAG_ICON = icon('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>');
export const BELL_ICON = icon('<path d="M6 10a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7"/><path d="M10 20.5h4"/>');
export const UP_ICON = icon('<path d="M6 15l6-6 6 6"/>');
export const DOWN_ICON = icon('<path d="M6 9l6 6 6-6"/>');
export const CLOSE_ICON = icon('<path d="M6 6l12 12M18 6L6 18"/>');
export const COMMENT_ICON = icon('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>');
export const DOWNLOAD_ICON = icon('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>');
export const EYE_ICON = icon('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>');
export const PLAY_ICON = icon('<path d="M8 5l11 7-11 7z"/>');
export const PAUSE_ICON = icon('<path d="M9 5v14M15 5v14"/>');
export const SOUND_ICON = icon('<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>');
export const MUTED_ICON = icon('<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>');
export const MORE_ICON = icon('<path d="M5 12h.01M12 12h.01M19 12h.01"/>', 3);
export const PLUS_ICON = icon('<path d="M12 5v14M5 12h14"/>');
export const FILTER_ICON = icon('<path d="M4 7h16M7 12h10M10 17h4"/>');
export const ARROW_ICON = icon('<path d="M5 12h14M13 6l6 6-6 6"/>');

export const ALBUM_ICON = icon('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>');
export const COVER_ICON = icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-4 4 3 3-2 6 4"/>');
