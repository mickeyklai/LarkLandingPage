/**
 * Pinterest API v5 client — auth, token rotation, rate-limit handling.
 *
 * Used by scripts/pinterest-auth.cjs (one-time consent) and
 * scripts/publish-pins.cjs (the drip publisher).
 *
 * Credentials come from .env.local (gitignored):
 *   PINTEREST_APP_ID       — app id / client id from developers.pinterest.com
 *   PINTEREST_APP_SECRET   — app secret
 *   PINTEREST_REDIRECT_URI — must match a redirect URI registered on the app
 *   PINTEREST_BOARD_NAME   — optional; defaults to the metadata board name
 *
 * Tokens are never written to .env.local. They live in .pinterest-tokens.json
 * (gitignored, chmod 600) because Pinterest rotates the refresh token on every
 * refresh — a continuous refresh token lasts 60 days and is replaced each time,
 * so the new one has to be persisted or the next run locks you out.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TOKEN_FILE = path.join(ROOT, '.pinterest-tokens.json');

const API_BASE = 'https://api.pinterest.com/v5';
const OAUTH_BASE = 'https://www.pinterest.com/oauth/';
const SCOPES = ['boards:read', 'boards:write', 'pins:read', 'pins:write'];

/** Refresh this far ahead of expiry so a long run never dies mid-queue. */
const TOKEN_SKEW_MS = 10 * 60 * 1000;

/** Load KEY=value from repo root; .env.local (override=true) wins over .env. */
function loadEnvFiles() {
    function loadFile(name, override) {
        const full = path.join(ROOT, name);
        if (!fs.existsSync(full)) {
            return;
        }
        const text = fs.readFileSync(full, 'utf8');
        for (const line of text.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) {
                continue;
            }
            const m = trimmed.match(/^export\s+(.+)$/);
            const body = m ? m[1].trim() : trimmed;
            const eq = body.indexOf('=');
            if (eq === -1) {
                continue;
            }
            const key = body.slice(0, eq).trim();
            let val = body.slice(eq + 1).trim();
            if (
                (val.startsWith('"') && val.endsWith('"')) ||
                (val.startsWith("'") && val.endsWith("'"))
            ) {
                val = val.slice(1, -1);
            }
            if (key && (override || process.env[key] === undefined)) {
                process.env[key] = val;
            }
        }
    }
    loadFile('.env', false);
    loadFile('.env.local', true);
}

loadEnvFiles();

class PinterestError extends Error {
    constructor(message, { status = 0, code = null, body = null, retryable = false } = {}) {
        super(message);
        this.name = 'PinterestError';
        this.status = status;
        this.code = code;
        this.body = body;
        this.retryable = retryable;
    }
}

const SETUP_HINT = [
    'Pinterest credentials missing. One-time setup:',
    '  1. Create an app at https://developers.pinterest.com/apps/ (Trial access is enough',
    '     to post to the account that owns the app).',
    '  2. On the app Configure tab, add redirect URI: http://localhost:8787/callback',
    '  3. Copy PINTEREST_APP_ID / PINTEREST_APP_SECRET into .env.local',
    '  4. Run: npm run pins:auth',
].join('\n');

function requireEnv(name) {
    const value = String(process.env[name] || '').trim();
    if (!value) {
        throw new PinterestError(`${name} is not set.\n\n${SETUP_HINT}`);
    }
    return value;
}

function config() {
    return {
        appId: requireEnv('PINTEREST_APP_ID'),
        appSecret: requireEnv('PINTEREST_APP_SECRET'),
        redirectUri:
            String(process.env.PINTEREST_REDIRECT_URI || '').trim() ||
            'http://localhost:8787/callback',
        // Apps created before 2025-09-25 must opt in to the rotating refresh token.
        continuousRefresh: String(process.env.PINTEREST_CONTINUOUS_REFRESH || '') === '1',
    };
}

function basicAuth({ appId, appSecret }) {
    return `Basic ${Buffer.from(`${appId}:${appSecret}`).toString('base64')}`;
}

/* ================================================================
   TOKEN STORE
================================================================ */

function readTokens() {
    if (!fs.existsSync(TOKEN_FILE)) {
        return null;
    }
    try {
        return JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
    } catch (error) {
        throw new PinterestError(
            `${TOKEN_FILE} is corrupt (${error.message}). Delete it and run: npm run pins:auth`
        );
    }
}

function writeTokens(tokens) {
    fs.writeFileSync(TOKEN_FILE, `${JSON.stringify(tokens, null, 2)}\n`, { mode: 0o600 });
    // Re-assert the mode in case the file already existed with looser bits.
    fs.chmodSync(TOKEN_FILE, 0o600);
}

function storeTokenResponse(payload, previous = null) {
    const now = Date.now();
    const tokens = {
        accessToken: payload.access_token,
        accessTokenExpiresAt: now + Number(payload.expires_in || 0) * 1000,
        // A refresh response may omit refresh_token; keep the one we already hold.
        refreshToken: payload.refresh_token || (previous && previous.refreshToken) || null,
        refreshTokenExpiresAt: payload.refresh_token_expires_at
            ? Number(payload.refresh_token_expires_at) * 1000
            : payload.refresh_token_expires_in
              ? now + Number(payload.refresh_token_expires_in) * 1000
              : previous && previous.refreshTokenExpiresAt,
        scope: payload.scope || (previous && previous.scope) || SCOPES.join(','),
        updatedAt: new Date(now).toISOString(),
    };
    writeTokens(tokens);
    return tokens;
}

/* ================================================================
   OAUTH
================================================================ */

function authorizeUrl(state) {
    const { appId, redirectUri } = config();
    const params = new URLSearchParams({
        client_id: appId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: SCOPES.join(','),
        state,
    });
    return `${OAUTH_BASE}?${params.toString()}`;
}

async function tokenRequest(form) {
    const cfg = config();
    const body = new URLSearchParams(form);
    if (cfg.continuousRefresh) {
        body.set('continuous_refresh', 'true');
    }
    const response = await fetch(`${API_BASE}/oauth/token`, {
        method: 'POST',
        headers: {
            Authorization: basicAuth(cfg),
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
    });
    const text = await response.text();
    let payload;
    try {
        payload = JSON.parse(text);
    } catch {
        payload = { raw: text };
    }
    if (!response.ok) {
        throw new PinterestError(
            `Token request failed (${response.status}): ${payload.message || payload.error_description || text}`,
            { status: response.status, body: payload }
        );
    }
    return payload;
}

/** Exchange the one-time ?code= from the consent redirect for tokens. */
async function exchangeCode(code) {
    const { redirectUri } = config();
    const payload = await tokenRequest({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
    });
    return storeTokenResponse(payload);
}

async function refreshTokens(previous) {
    if (!previous || !previous.refreshToken) {
        throw new PinterestError(`No stored refresh token. Run: npm run pins:auth`);
    }
    if (previous.refreshTokenExpiresAt && previous.refreshTokenExpiresAt < Date.now()) {
        throw new PinterestError(
            `Refresh token expired on ${new Date(previous.refreshTokenExpiresAt).toDateString()}. Re-authorize: npm run pins:auth`
        );
    }
    const payload = await tokenRequest({
        grant_type: 'refresh_token',
        refresh_token: previous.refreshToken,
    });
    return storeTokenResponse(payload, previous);
}

async function getAccessToken() {
    const tokens = readTokens();
    if (!tokens) {
        // Surface the whole setup path when the app itself was never configured,
        // rather than pointing at pins:auth which would fail for the same reason.
        if (!String(process.env.PINTEREST_APP_ID || '').trim()) {
            throw new PinterestError(SETUP_HINT);
        }
        throw new PinterestError(`Not authorized yet. Run: npm run pins:auth`);
    }
    if (tokens.accessToken && tokens.accessTokenExpiresAt - TOKEN_SKEW_MS > Date.now()) {
        return tokens.accessToken;
    }
    const refreshed = await refreshTokens(tokens);
    return refreshed.accessToken;
}

/* ================================================================
   REQUESTS
================================================================ */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Honours Retry-After on 429 and backs off on 5xx. Everything else fails fast,
 * because retrying a 400 just burns quota against the write-rate ceiling.
 */
async function apiRequest(method, endpoint, { body = null, attempts = 4 } = {}) {
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        const token = await getAccessToken();
        const response = await fetch(`${API_BASE}${endpoint}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: body ? JSON.stringify(body) : undefined,
        });

        const text = await response.text();
        let payload;
        try {
            payload = text ? JSON.parse(text) : {};
        } catch {
            payload = { raw: text };
        }

        if (response.ok) {
            return payload;
        }

        const detail = payload.message || payload.raw || response.statusText;
        const retryable = response.status === 429 || response.status >= 500;
        lastError = new PinterestError(`${method} ${endpoint} → ${response.status}: ${detail}`, {
            status: response.status,
            code: payload.code || null,
            body: payload,
            retryable,
        });

        if (!retryable || attempt === attempts) {
            throw lastError;
        }

        const retryAfter = Number(response.headers.get('retry-after'));
        const wait = Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : Math.min(60000, 2 ** attempt * 1000) + Math.floor(Math.random() * 1000);
        console.warn(`  ↻ ${response.status} on ${endpoint}; retrying in ${Math.round(wait / 1000)}s (attempt ${attempt}/${attempts})`);
        await sleep(wait);
    }
    throw lastError;
}

/* ================================================================
   ENDPOINTS
================================================================ */

async function listBoards() {
    const boards = [];
    let bookmark = null;
    do {
        const query = new URLSearchParams({ page_size: '100' });
        if (bookmark) {
            query.set('bookmark', bookmark);
        }
        const page = await apiRequest('GET', `/boards?${query.toString()}`);
        boards.push(...(page.items || []));
        bookmark = page.bookmark || null;
    } while (bookmark);
    return boards;
}

async function createBoard(name, description) {
    return apiRequest('POST', '/boards', {
        body: { name, description, privacy: 'PUBLIC' },
    });
}

/**
 * Finds the board by exact (case-insensitive) name, optionally creating it.
 * Pinterest allows duplicate board names, so the first match wins and the
 * caller is told which id was picked.
 */
async function resolveBoardId(name, { create = false, description = '' } = {}) {
    const boards = await listBoards();
    const wanted = name.trim().toLowerCase();
    const match = boards.find((board) => String(board.name || '').trim().toLowerCase() === wanted);
    if (match) {
        return { id: match.id, created: false };
    }
    if (!create) {
        const available = boards.map((b) => `  - ${b.name}`).join('\n') || '  (no boards yet)';
        throw new PinterestError(
            `Board "${name}" not found. Create it on Pinterest, or pass --create-board.\nBoards on this account:\n${available}`
        );
    }
    const board = await createBoard(name, description);
    return { id: board.id, created: true };
}

/** Creates a Pin from a local image file. Publishes immediately — v5 has no scheduling. */
async function createPin({ boardId, title, description, link, altText, imagePath }) {
    const ext = path.extname(imagePath).toLowerCase();
    const contentType = ext === '.png' ? 'image/png' : 'image/jpeg';
    const data = fs.readFileSync(imagePath).toString('base64');

    return apiRequest('POST', '/pins', {
        body: {
            board_id: boardId,
            title: title.slice(0, 100),
            description: description.slice(0, 800),
            link,
            alt_text: (altText || title).slice(0, 500),
            media_source: { source_type: 'image_base64', content_type: contentType, data },
        },
    });
}

module.exports = {
    PinterestError,
    SCOPES,
    TOKEN_FILE,
    authorizeUrl,
    config,
    createPin,
    exchangeCode,
    getAccessToken,
    readTokens,
    resolveBoardId,
    sleep,
};
