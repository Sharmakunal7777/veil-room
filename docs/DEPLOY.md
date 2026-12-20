# Host Veil Room for a classroom demo

Use the [alwaysdata Free plan](https://help.alwaysdata.com/en/docs/admin-billing/billing/public-cloud-prices/) for a personal noncommercial project. It includes 1 GB disk, 256 MB RAM, 1/4 CPU, and the account's alwaysdata.net address. Use one Node.js **website**. Do not add a paid service, payment card, AI subscription, custom domain or separate database. If enrollment requires payment, stop. No-card accounts may experience stricter filtering.

## First deployment

1. Choose a lowercase account name on https://www.alwaysdata.com/en/ and select Free. In Environment > Node.js choose 22. In Remote access > SSH/SFTP enable the primary SSH user matching your account name. Check the server fingerprint there before accepting the SSH prompt. Keep passwords private.
2. Use GitHub Desktop to fetch and pull main. Open the repository in VS Code. In Terminal > New Terminal run the following with your own account name instead of ACCOUNT. Windows needs Node 22, Git, OpenSSH Client and tar.

~~~powershell
npm.cmd ci
npm.cmd run deploy -- ACCOUNT
~~~

The command checks that main is clean and matches GitHub, runs tests and a local build, then copies a runtime archive over SCP. Enter the SSH password in the terminal when prompted (possibly twice). No local DB or environment file is copied. The server installs production packages, creates ~/veil-data and switches ~/veil-current to the new release. Use npm.cmd run deploy -- --check for a local package check with no upload.

3. In Web > Sites edit the default site for ACCOUNT.alwaysdata.net. Select Node.js, force HTTPS in the SSL settings and disable HTTP caching. Use the exact command printed after upload. Example:

~~~text
node /home/ACCOUNT/veil-current/server/index.mjs
~~~

Set the following environment variables on that site, replacing ACCOUNT. No trailing slash on the origin.

~~~text
NODEJS_VERSION=22
PUBLIC_ORIGIN=https://ACCOUNT.alwaysdata.net
DB_PATH=/home/ACCOUNT/veil-data/veil-room.sqlite
~~~

Leave IP and PORT to the host. Only use hosted mode behind the [trusted HTTPS proxy](https://help.alwaysdata.com/en/docs/web-hosting/sites/http-stack/) that overwrites X-Forwarded-Proto and X-Real-IP. Keep the database outside dist and any static web root. Save and restart the site. Use only one process writing this database.

4. Visit https://ACCOUNT.alwaysdata.net/api/health and check for hosted-prototype. Then open the main HTTPS address. If live chat stays offline, check the site logs, Node version, exact hostname and SSL certificate. A 403 indicates a host, protocol or origin mismatch. See [Node setup](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/) and [SSH](https://help.alwaysdata.com/en/docs/web-hosting/remote-access/ssh/).

## Demonstration and updates

Use two different browsers or devices and two fictional accounts with unique test passwords. Create a room on one and enter the exact phrase on the other. Verify fingerprints through a trusted channel. Check room messages, replies, private requests, accept/decline with different pairs, blocking, reports and recovery codes. Reload both browsers and restart the site to confirm persistence. Keep the same browser profile for each guest. Localhost keys and accounts do not transfer to the hosted origin.

For updates, push main in GitHub Desktop, rerun the deployment command, then restart the site. This is manual deployment. Monitor the disk quota. Old releases stay under ~/veil-releases. Remove only confirmed unused releases via SFTP. Never delete the active release or ~/veil-data. Monitor the database size because SQL.js exports the whole database in memory. The host may retain backups after expiry.

This is a small experimental demo. Anyone with the URL can register. Use fictional data only. There is no active moderation service or independent encryption audit. Disable the site after your demonstration if it is unattended.
