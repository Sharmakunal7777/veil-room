import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const url = 'http://127.0.0.1:5173/';
async function ready() {
  try {
    const health = await fetch(url + 'api/health', {signal: AbortSignal.timeout(1500)});
    if (!health.ok || (await health.json()).encryption !== 'client-envelope-v1') return false;
    const page = await fetch(url, {signal: AbortSignal.timeout(1500)});
    return page.ok && (await page.text()).includes('<title>Veil Room');
  } catch {
    return false;
  }
}

let server;
if (!await ready()) {
  server = spawn(process.execPath, ['server/index.mjs'], {
    env: {...process.env, PORT: '5173'}, stdio: 'inherit'
  });
  const deadline = Date.now() + 30000;
  while (!await ready()) {
    if (server.exitCode !== null || Date.now() > deadline) {
      server.kill();
      throw Error('Could not reach Veil Room on port 5173. Close any other server using that port and retry.');
    }
    await delay(400);
  }
}
console.log('Veil Room and API ready at ' + url);
if (!process.argv.includes('--check')) {
  console.log('Keep the server window open while chatting. Press Ctrl+C to stop.');
  spawn('explorer.exe', [url], {stdio:'ignore', windowsHide:true}).unref();
} else {
  server?.kill();
}
