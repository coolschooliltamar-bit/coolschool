// "אלומה נסיונות" (31.12, the user's choice): a completely separate app, the same as the regular one, for trying new things first.
// Its build sets window.ALUMA_BETA. A feature listed here with stage 'beta' exists only there – simply part of the app, with a
// small "בטא" mark next to it; the regular app behaves as if it was never written. When the user approves a feature, change
// its stage to 'live' (one word): it is in both apps from the next build, without the mark.
export const FEATURES = {
  actions: 'beta',   // "פעולות במשוב": full messages and sending, justification requests, trips – the menu and the chat
  family: 'beta',    // a parent's account: every child, choosing between them
  teacher: 'beta',   // a teacher's account: attendance, topic, homework
  changes: 'beta',   // the timetable changes Mashov itself shows
};
export const isBeta = () => globalThis.ALUMA_BETA === true;
export const on = id => FEATURES[id] === 'live' || (FEATURES[id] === 'beta' && isBeta());
export const tag = id => (FEATURES[id] === 'beta' && isBeta() ? ' <span class="beta-tag">בטא</span>' : '');
