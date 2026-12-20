import {createPublicKey, verify} from 'node:crypto';
import {signedBytes} from '../src/envelope.mjs';

function publicKey(encoded) {
  const der = Buffer.from(encoded,'base64');
  const key = createPublicKey({key:der,format:'der',type:'spki'});
  if (key.export({format:'der',type:'spki'}).toString('base64') !== encoded) throw Error('Invalid key');
  return key;
}

export function validDevice(box, signing) {
  try {
    const rsa = publicKey(box);
    const ec = publicKey(signing);
    return rsa.asymmetricKeyType === 'rsa' && rsa.asymmetricKeyDetails.modulusLength === 3072 &&
      ec.asymmetricKeyType === 'ec' && ec.asymmetricKeyDetails.namedCurve === 'prime256v1';
  } catch { return false; }
}

function binary(value, min, max=min) {
  if (typeof value !== 'string') return false;
  const bytes = Buffer.from(value,'base64');
  return bytes.length >= min && bytes.length <= max && bytes.toString('base64') === value;
}

export function validPacket(request, directory, active) {
  try {
    const {body,id,peer,replyId} = request.body;
    const p = JSON.parse(body);
    const sender = request.member.label;
    const recipients = peer ? [sender,peer] : active;
    if (p.v !== 1 || p.id !== id || p.room !== request.room.id || p.sender !== sender ||
        p.peer !== (peer || '') || p.reply !== (replyId ?? null) ||
        Object.keys(p).length !== 10 || JSON.stringify(p) !== body ||
        !binary(p.iv,12) || !binary(p.ciphertext,17,6016) || !binary(p.signature,64) ||
        Object.keys(p.keys).length !== recipients.length ||
        !recipients.every(name => directory[name] && binary(p.keys[name],384))) return false;
    return verify('sha256',signedBytes(p),{
      key:publicKey(directory[sender].verify),dsaEncoding:'ieee-p1363'
    },Buffer.from(p.signature,'base64'));
  } catch { return false; }
}
