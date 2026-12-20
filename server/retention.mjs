// Retain room tombstones so an expired phrase cannot unexpectedly identify a new room.
// Delete conversation content and associated reports together, atomically.
export function purgeExpiredContent(db, now = Date.now()) {
  db.run('BEGIN');
  try {
    db.run('DELETE FROM reports WHERE message_id IN (SELECT messages.id FROM messages JOIN rooms ON rooms.id=messages.room_id WHERE rooms.expires<=?)', [now]);
    db.run('DELETE FROM messages WHERE room_id IN (SELECT id FROM rooms WHERE expires<=?)', [now]);
    db.run('DELETE FROM requests WHERE room_id IN (SELECT id FROM rooms WHERE expires<=?)', [now]);
    db.run('DELETE FROM sessions WHERE expires<=?', [now]);
    db.run('COMMIT');
  } catch (error) { db.run('ROLLBACK'); throw error; }
}
