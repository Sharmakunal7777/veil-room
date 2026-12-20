import { spawn } from 'node:child_process';
const server = spawn(process.execPath, ['--watch', 'server/index.mjs'], { stdio: 'inherit' });
const web = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1'], { stdio: 'inherit' });
function stop() { server.kill(); web.kill(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
server.on('exit', () => web.kill()); web.on('exit', () => server.kill());
