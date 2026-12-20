const rsa = { name: 'RSA-OAEP', hash: 'SHA-256' };
const ec = { name: 'ECDSA', namedCurve: 'P-256' };
const sign = { name: 'ECDSA', hash: 'SHA-256' };
const encode = value => btoa(String.fromCharCode(...new Uint8Array(value)));
const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const bytes = value => new TextEncoder().encode(value);

export async function generateDevice() {
  const decrypt = await crypto.subtle.generateKey({
    ...rsa, modulusLength: 3072, publicExponent: new Uint8Array([1,0,1])
  }, false, ['encrypt', 'decrypt']);
  const signer = await crypto.subtle.generateKey(ec, false, ['sign', 'verify']);
  return {
    decrypt: decrypt.privateKey, signer: signer.privateKey,
    publicKeys: {
      box: encode(await crypto.subtle.exportKey('spki', decrypt.publicKey)),
      verify: encode(await crypto.subtle.exportKey('spki', signer.publicKey))
    }
  };
}

export async function fingerprint(keys) {
  const digest = await crypto.subtle.digest('SHA-256', bytes(keys.box + '.' + keys.verify));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,'0')).join('').match(/.{8}/g).join(' ');
}

export function signedBytes(packet) {
  return bytes(JSON.stringify([packet.v, packet.room, packet.id, packet.sender,
    packet.peer, packet.reply, packet.iv, packet.keys, packet.ciphertext]));
}

/** @param {string|null} reply */
export async function seal(device, state, id, text, peer = '', reply = null) {
  if (!text.trim() || text.length > 2000) throw Error('Use 1 to 2,000 characters.');
  const recipients = peer ? [state.label, peer] : [state.label, ...state.members.map(m => m.guest)];
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const packet = { v: 1, room: state.id, id, sender: state.label, peer, reply, iv: encode(iv), keys: {} };
  try {
    for (const name of recipients.sort()) {
      const entry = state.directory[name];
      if (!entry) throw Error('Waiting for ' + name + ' to open this room and register a key.');
      const target = await crypto.subtle.importKey('spki', decode(entry.box), rsa, false, ['encrypt']);
      packet.keys[name] = encode(await crypto.subtle.encrypt(rsa, target, secret));
    }
  } finally { secret.fill(0); }
  packet.ciphertext = encode(await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, bytes(text)));
  packet.signature = encode(await crypto.subtle.sign(sign, device.signer, signedBytes(packet)));
  return JSON.stringify(packet);
}

export async function unseal(device, state, message, peer = '') {
  const packet = JSON.parse(message.body);
  const recipient = peer && message.guest !== state.label ? state.label : peer;
  if (packet.v !== 1 || packet.room !== state.id || packet.id !== message.id ||
      packet.reply !== message.reply_id || packet.sender !== message.guest ||
      packet.peer !== recipient || (peer && ![peer,state.label].includes(message.guest))) {
    throw Error('Message context mismatch');
  }
  const sender = state.directory[message.guest];
  const key = await crypto.subtle.importKey('spki', decode(sender.verify), ec, false, ['verify']);
  if (!await crypto.subtle.verify(sign, key, decode(packet.signature), signedBytes(packet))) {
    throw Error('Invalid signature');
  }
  const secret = await crypto.subtle.decrypt(rsa, device.decrypt, decode(packet.keys[state.label]));
  const contentKey = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['decrypt']);
  new Uint8Array(secret).fill(0);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:decode(packet.iv)}, contentKey, decode(packet.ciphertext));
  return new TextDecoder('utf-8',{fatal:true}).decode(plain);
}
