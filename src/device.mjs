import { generateDevice, fingerprint, unseal } from './envelope.mjs';

function openStore() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('veil-room-keys',1);
    request.onupgradeneeded = () => request.result.createObjectStore('devices');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function prepare(state, api) {
  const slot = state.id + '/' + state.label;
  return navigator.locks.request('veil:' + slot, async () => {
    const db = await openStore();
    try {
      let device = await new Promise((resolve,reject) => {
        const read = db.transaction('devices').objectStore('devices').get(slot);
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      if (!device && state.directory[state.label]) throw Error('Open this room in its original browser profile. The private key is missing here.');
      device ??= await generateDevice();
      device.pins ??= {};
      const directory = {...state.directory};
      directory[state.label] ??= device.publicKeys;
      const own = await fingerprint(device.publicKeys);
      if (own !== await fingerprint(directory[state.label])) throw Error('Your room key changed. Sending stopped.');
      for (const [name, keys] of Object.entries(directory)) {
        const code = await fingerprint(keys);
        if (device.pins[name] && device.pins[name] !== code) throw Error('Key changed for ' + name + '. Sending stopped.');
        device.pins[name] = code;
      }
      await new Promise((resolve,reject) => {
        const tx = db.transaction('devices','readwrite');
        tx.objectStore('devices').put(device,slot);
        tx.oncomplete = () => resolve(true);
        tx.onabort = () => reject(tx.error);
      });
      if (!state.directory[state.label]) {
        await api('/rooms/' + state.id + '/keys', {label:state.label,...device.publicKeys});
        state.directory = directory;
      }
      return device;
    } finally { db.close(); }
  });
}

export async function readChat(device,state,rows,peer='') {
  return Promise.all(rows.map(async row => {
    try { return {...row,body:await unseal(device,state,row,peer)}; }
    catch { return {...row,body:'Unable to verify or decrypt this message.'}; }
  }));
}
