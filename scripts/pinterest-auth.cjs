#!/usr/bin/env node
/**
 * One-time Pinterest authorization. Run once, then again only if the refresh
 * token lapses (60 days with no publish runs).
 *
 *   npm run pins:auth
 *
 * Opens the consent page, catches the redirect on a throwaway localhost server,
 * exchanges the code, and writes .pinterest-tokens.json (chmod 600, gitignored).
 *
 * If you registered a non-localhost redirect URI, complete consent in the
 * browser and hand the script the code yourself:
 *   node scripts/pinterest-auth.cjs --code=<code from the redirect URL>
 */

'use strict';

const crypto = require('crypto');
const http = require('http');
const { exec } = require('child_process');
const { URL } = require('url');

const { authorizeUrl, config, exchangeCode, readTokens, SCOPES, TOKEN_FILE } = require('./pinterest-api.cjs');

function openBrowser(url) {
    const command =
        process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
    exec(`${command} "${url}"`, (error) => {
        if (error) {
            console.log('Could not open a browser automatically. Open this URL manually:\n');
            console.log(`  ${url}\n`);
        }
    });
}

/** Serves the redirect URI once and resolves with the authorization code. */
function awaitRedirect(redirectUri, expectedState) {
    const parsed = new URL(redirectUri);
    if (!['localhost', '127.0.0.1'].includes(parsed.hostname)) {
        throw new Error(
            `PINTEREST_REDIRECT_URI is ${redirectUri}, which this script cannot listen on.\n` +
                `Complete consent in the browser, then run:\n` +
                `  node scripts/pinterest-auth.cjs --code=<code>`
        );
    }
    const port = Number(parsed.port) || 80;

    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            const url = new URL(req.url, `http://${parsed.hostname}:${port}`);
            if (url.pathname !== parsed.pathname) {
                res.writeHead(404).end('Not found');
                return;
            }

            const code = url.searchParams.get('code');
            const state = url.searchParams.get('state');
            const error = url.searchParams.get('error');

            const done = (message) => {
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end(
                    `<body style="background:#000;color:#f0f0f0;font:16px/1.6 Georgia,serif;display:grid;place-items:center;height:100vh;margin:0">` +
                        `<p style="color:#00ebff">${message}</p></body>`
                );
                server.close();
            };

            if (error) {
                done(`Authorization denied: ${error}`);
                reject(new Error(`Pinterest returned error=${error}`));
                return;
            }
            if (state !== expectedState) {
                done('State mismatch — request rejected.');
                reject(new Error('State mismatch; possible CSRF. Run pins:auth again.'));
                return;
            }
            if (!code) {
                done('No authorization code in the redirect.');
                reject(new Error('Redirect carried no ?code= parameter.'));
                return;
            }

            done('Authorized. You can close this tab and return to the terminal.');
            resolve(code);
        });

        server.on('error', (error) => {
            reject(
                error.code === 'EADDRINUSE'
                    ? new Error(`Port ${port} is busy. Free it or point PINTEREST_REDIRECT_URI at another port.`)
                    : error
            );
        });

        server.listen(port, parsed.hostname);
        setTimeout(() => {
            server.close();
            reject(new Error('Timed out after 5 minutes waiting for the Pinterest redirect.'));
        }, 5 * 60 * 1000).unref();
    });
}

async function main() {
    const codeArg = process.argv.slice(2).find((arg) => arg.startsWith('--code='));
    const { redirectUri } = config();

    let code;
    if (codeArg) {
        code = codeArg.slice('--code='.length).trim();
    } else {
        const state = crypto.randomBytes(16).toString('hex');
        const url = authorizeUrl(state);
        console.log(`Requesting scopes: ${SCOPES.join(', ')}`);
        console.log(`Listening for the redirect on ${redirectUri}\n`);
        console.log('Opening the Pinterest consent page…\n');
        const pending = awaitRedirect(redirectUri, state);
        openBrowser(url);
        code = await pending;
    }

    const tokens = await exchangeCode(code);
    const expires = new Date(tokens.refreshTokenExpiresAt || Date.now()).toDateString();
    console.log(`\n✓ Authorized. Tokens written to ${TOKEN_FILE} (chmod 600, gitignored).`);
    console.log(`  Access token valid until  ${new Date(tokens.accessTokenExpiresAt).toLocaleString()}`);
    console.log(`  Refresh token valid until ${expires} — it rotates on every publish run.`);
    console.log(`\nNext: npm run pins:plan`);
}

main().catch((error) => {
    console.error(`\n✗ ${error.message}`);
    if (!readTokens()) {
        console.error('\nNo tokens were written.');
    }
    process.exit(1);
});
