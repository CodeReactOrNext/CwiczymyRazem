/** How many messages a room loads at a time — on entering and on "Show older". */
export const CHAT_LIMIT_MESSAGE = 50;
/**
 * The most a room ever listens to: the page it opens on plus one more. "Show older" goes up
 * once, and the search for the first unread message stops at the same line.
 */
export const CHAT_MAX_MESSAGES = CHAT_LIMIT_MESSAGE * 2;
export const CHAT_LIMIT_MESSAGE_LENGTH = 2000;
