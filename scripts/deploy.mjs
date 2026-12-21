import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const account = process.argv[2];
const check = account === '--check';
if (!check && !/^[a-z0-9][a-z0-9-]{0,61}$/.test(account || '')) {
  throw Error('Use npm run deploy -- ACCOUNT with your lowercase alwaysdata account name.');
}
const read = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const run = (file, ...args) => execFileSync(file, args, {stdio:'inherit'});
const sha = read('rev-parse','HEAD');
if (!check) {
  if (read('status','--porcelain') || read('branch','--show-current') !== 'main')
    throw Error('Commit your changes on main before deploying.');
  const remote = read('ls-remote','origin','refs/heads/main').split(/\s/)[0];
  if (remote !== sha) throw Error('Sync main with GitHub Desktop before deploying.');
}
const temp = mkdtempSync(join(tmpdir(),'veil-deploy-'));
try {
  for (const task of ['test','run build'])
    run(process.execPath,process.env.npm_execpath,...task.split(' '));
  const bundle = join(temp, 'release.tar.gz');
  const files = ['package.json','package-lock.json','src/model.mjs','src/envelope.mjs',
    'server/index.mjs','server/chat.mjs','server/hosting.mjs','server/packets.mjs','server/recovery.mjs','server/retention.mjs','dist/index.html',
    ...readdirSync('dist/assets').filter(f=>/^[\w.-]+\.(js|css)$/.test(f)).map(f=>'dist/assets/'+f)];
  run('tar','-czf',bundle,...files);
  run('tar','-tzf',bundle);
  if (!check) {
    const target = account+'@ssh-'+account+'.alwaysdata.net';
    const name = 'veil-'+sha.slice(0,12)+'-'+Date.now();
    run('scp',bundle,target+':'+name+'.tar.gz');
    // Keep the previous release active until the new runtime dependencies install.
    const setup = [
      'set -eu','umask 077','cd "$HOME"','mkdir -p veil-data veil-releases',
      'mkdir veil-releases/'+name,
      'tar -xzf '+name+'.tar.gz -C veil-releases/'+name,
      'rm '+name+'.tar.gz','cd veil-releases/'+name,
      'NODEJS_VERSION=22 npm ci --omit=dev --ignore-scripts --no-audit --no-fund',
      'cd "$HOME"','ln -s veil-releases/'+name+' '+name+'.link',
      'mv -Tf '+name+'.link veil-current'
    ];
    run('ssh',target,setup.join(' && '));
    console.log('Release installed. Configure or restart the Node.js site in Web > Sites.');
    console.log('Command: node /home/'+account+'/veil-current/server/index.mjs');
    console.log('PUBLIC_ORIGIN=https://'+account+'.alwaysdata.net');
    console.log('DB_PATH=/home/'+account+'/veil-data/veil-room.sqlite');
  } else console.log('Package checked locally. No upload.');
} finally { rmSync(temp,{recursive:true,force:true}); }
