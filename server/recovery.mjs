import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
const digest = code => createHash('sha256').update(code).digest('hex');
function get(db,sql,values){const s=db.prepare(sql);try{s.bind(values);return s.step()?s.getAsObject():null;}finally{s.free();}}
export function installRecovery(db){db.run('CREATE TABLE IF NOT EXISTS recovery(user_id TEXT PRIMARY KEY REFERENCES users(id), verifier TEXT NOT NULL)');}
export function issueRecovery(db,userId,password){
 const user=get(db,'SELECT * FROM users WHERE id=?',[userId]);
 if(typeof password!=='string'||password.length>128||!user||!timingSafeEqual(scryptSync(password,user.salt,64),Buffer.from(user.hash,'hex')))return null;
 const code=randomBytes(32).toString('hex');db.run('INSERT OR REPLACE INTO recovery VALUES(?,?)',[userId,digest(code)]);return code;
}
export function resetWithRecovery(db,username,code,password){
 if(typeof username!=='string'||typeof code!=='string'||!/^[a-f0-9]{64}$/.test(code)||typeof password!=='string'||password.length<12||password.length>128)return false;
 const user=get(db,'SELECT users.id,recovery.verifier FROM users JOIN recovery ON users.id=recovery.user_id WHERE username=?',[username.toLowerCase()]);
 if(!user||!timingSafeEqual(Buffer.from(digest(code),'hex'),Buffer.from(user.verifier,'hex')))return false;
 const salt=randomBytes(16).toString('hex'),hash=scryptSync(password,salt,64).toString('hex');
 db.run('BEGIN');try{db.run('UPDATE users SET salt=?,hash=? WHERE id=?',[salt,hash,user.id]);db.run('DELETE FROM recovery WHERE user_id=?',[user.id]);db.run('DELETE FROM sessions WHERE user_id=?',[user.id]);db.run('COMMIT');}catch(e){db.run('ROLLBACK');throw e;}return true;
}
