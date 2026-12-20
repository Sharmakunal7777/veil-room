export const SAMPLE = 'lanterns under a violet sky';
export function phraseError(phrase) {
  if (phrase.length < 12 || phrase.length > 80) return 'Use a complete phrase between 12 and 80 characters.';
  if (phrase !== phrase.trim() || /\s{2,}/.test(phrase)) return 'Use single spaces, with no spaces at either end.';
  return '';
}
export function findRoom(rooms, phrase, now = Date.now()) {
  const room = rooms.find(r => r.phrase === phrase);
  if (!room) return { error: 'No room found. Check the complete phrase, including capitalization.' };
  if (room.expires <= now) return { error: 'This room has expired. Create a new room to start fresh.' };
  return { room };
}
export function canChat(status, blocked, expired) { return status === 'accepted' && !blocked && !expired; }
export function messageError(text) { return !text.trim() ? 'Write a message first.' : text.trim().length > 2000 ? 'Messages can contain at most 2,000 characters.' : ''; }
