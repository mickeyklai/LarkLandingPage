#!/usr/bin/env node
/**
 * Drip-publishes the generated pins to Pinterest via API v5.
 *
 * Pinterest API v5 has no scheduled-publish field — POST /v5/pins goes live
 * immediately — so the schedule lives here: `--plan` writes a dated queue and
 * every `--run` publishes only the items whose slot has passed. Run it on a
 * timer (launchd / cron / CI) and the 20 pins trickle out 2 per day.
 *
 *   node scripts/publish-pins.cjs --plan            # build the queue
 *   node scripts/publish-pins.cjs --status          # show it
 *   node scripts/publish-pins.cjs --run             # publish whatever is due
 *   node scripts/publish-pins.cjs --run --dry-run   # rehearse, no writes
 *
 * Queue state lives in .pins-publish-state.json at the repo root — deliberately
 * outside out/, so clearing generated assets can never cause a double-post.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const { PinterestError, createPin, resolveBoardId, sleep } = require('./pinterest-api.cjs');

const ROOT = path.join(__dirname, '..');
const STATE_FILE = path.join(ROOT, '.pins-publish-state.json');
const DEFAULT_METADATA = path.join(ROOT, 'out', 'pins', 'pins-metadata.json');

const DEFAULTS = {
    perDay: 2,
    times: ['11:00', '20:00'],
    gapMs: 8000,
};

/* ================================================================
   CLI
================================================================ */

function parseArgs(argv) {
    const args = {
        mode: null,
        metadata: DEFAULT_METADATA,
        state: STATE_FILE,
        perDay: DEFAULTS.perDay,
        times: DEFAULTS.times,
        gapMs: DEFAULTS.gapMs,
        start: null,
        max: Infinity,
        dryRun: false,
        createBoard: false,
        reset: false,
        keep: false,
    };

    for (const arg of argv) {
        const [rawKey, value = ''] = arg.replace(/^--/, '').split('=');
        const key = rawKey.trim();
        switch (key) {
            case 'plan':
            case 'status':
            case 'run':
                args.mode = key;
                break;
            case 'dry-run':
                args.dryRun = true;
                break;
            case 'create-board':
                args.createBoard = true;
                break;
            case 'reset':
                args.reset = true;
                break;
            case 'keep':
                args.keep = true;
                break;
            case 'now':
                args.start = 'now';
                break;
            case 'metadata':
                args.metadata = path.resolve(ROOT, value);
                break;
            case 'state':
                args.state = path.resolve(ROOT, value);
                break;
            case 'per-day':
                args.perDay = Number(value);
                break;
            case 'times':
                args.times = value.split(',').map((t) => t.trim()).filter(Boolean);
                break;
            case 'gap-ms':
                args.gapMs = Number(value);
                break;
            case 'start':
                args.start = value;
                break;
            case 'max':
                args.max = Number(value);
                break;
            default:
                throw new Error(`Unknown flag: --${key}`);
        }
    }

    if (!args.mode) {
        throw new Error('Pass one of --plan, --status, or --run.');
    }
    if (!Number.isInteger(args.perDay) || args.perDay < 1) {
        throw new Error('--per-day must be a positive integer.');
    }
    if (args.times.length < args.perDay) {
        throw new Error(
            `--per-day=${args.perDay} needs at least ${args.perDay} --times slots (got ${args.times.length}).`
        );
    }
    for (const time of args.times) {
        if (!/^\d{1,2}:\d{2}$/.test(time)) {
            throw new Error(`--times entries must look like 11:00 (got "${time}").`);
        }
    }
    return args;
}

/* ================================================================
   PLANNING
================================================================ */

/** Local-time slot builder; returns a Date for day N at HH:MM. */
function slotAt(baseDate, dayOffset, time) {
    const [hours, minutes] = time.split(':').map(Number);
    const date = new Date(baseDate);
    date.setDate(date.getDate() + dayOffset);
    date.setHours(hours, minutes, 0, 0);
    return date;
}

/**
 * `count` publish slots, perDay of them per calendar day at the configured times.
 * With --start=now the first pin goes out immediately and the rest take the next
 * *future* slots, so planning at 11pm does not dump the whole day's quota at once.
 */
function buildSlots(count, args) {
    const now = new Date();
    const immediate = args.start === 'now';
    const slots = [];

    let base;
    if (immediate) {
        base = new Date(now);
        slots.push(new Date(now));
    } else if (args.start) {
        base = new Date(`${args.start}T00:00:00`);
        if (Number.isNaN(base.getTime())) {
            throw new Error(`--start must be YYYY-MM-DD or "now" (got "${args.start}").`);
        }
    } else {
        // Default to tomorrow so a plan built late at night does not fire instantly.
        base = new Date(now);
        base.setDate(base.getDate() + 1);
    }

    for (let day = 0; slots.length < count; day += 1) {
        for (let i = 0; i < args.perDay && slots.length < count; i += 1) {
            const slot = slotAt(base, day, args.times[i]);
            if (immediate && slot <= now) {
                continue;
            }
            slots.push(slot);
        }
    }
    return slots;
}

function readMetadata(file) {
    if (!fs.existsSync(file)) {
        throw new Error(`No pin metadata at ${path.relative(ROOT, file)}. Run: npm run pins`);
    }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(parsed.pins) || parsed.pins.length === 0) {
        throw new Error(`${path.relative(ROOT, file)} contains no pins.`);
    }
    return parsed;
}

function buildPlan(args) {
    const metadata = readMetadata(args.metadata);
    const outDir = path.dirname(args.metadata);

    const slots = buildSlots(metadata.pins.length, args);

    const items = metadata.pins.map((pin, index) => {
        const imagePath = path.join(outDir, pin.fileName);
        if (!fs.existsSync(imagePath)) {
            throw new Error(`${pin.fileName} is listed in the metadata but missing from ${path.relative(ROOT, outDir)}/. Run: npm run pins`);
        }
        return {
            fileName: pin.fileName,
            imagePath: path.relative(ROOT, imagePath),
            title: pin.title,
            description: pin.description,
            link: pin.link,
            scheduledAt: slots[index].toISOString(),
            status: 'pending',
            attempts: 0,
            pinId: null,
            publishedAt: null,
            lastError: null,
        };
    });

    return {
        board: metadata.board,
        boardId: null,
        link: metadata.link,
        perDay: args.perDay,
        times: args.times,
        createdAt: new Date().toISOString(),
        items,
    };
}

function readState(file) {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

function writeState(file, state) {
    fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

/* ================================================================
   REPORTING
================================================================ */

const ICONS = { pending: '·', published: '✓', failed: '✗' };

function printStatus(state) {
    const counts = { pending: 0, published: 0, failed: 0 };
    console.log(`Board: ${state.board}`);
    console.log(`Link:  ${state.link}`);
    console.log(`Plan:  ${state.perDay}/day at ${state.times.join(', ')} local\n`);

    for (const item of state.items) {
        counts[item.status] += 1;
        const when = new Date(item.scheduledAt);
        const due = when <= new Date() && item.status === 'pending' ? ' (due now)' : '';
        console.log(
            `  ${ICONS[item.status]} ${item.fileName}  ${when.toLocaleString()}${due}` +
                (item.pinId ? `  pin:${item.pinId}` : '') +
                (item.lastError ? `  — ${item.lastError}` : '')
        );
    }
    console.log(
        `\n${counts.published} published · ${counts.pending} pending · ${counts.failed} failed`
    );
}

/* ================================================================
   PUBLISHING
================================================================ */

async function run(args) {
    const state = readState(args.state);
    if (!state) {
        throw new Error(`No queue at ${path.relative(ROOT, args.state)}. Run: npm run pins:plan`);
    }

    const now = new Date();
    const due = state.items
        .filter((item) => item.status === 'pending' && new Date(item.scheduledAt) <= now)
        .slice(0, args.max);

    if (due.length === 0) {
        const next = state.items
            .filter((item) => item.status === 'pending')
            .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))[0];
        console.log(
            next
                ? `Nothing due. Next pin (${next.fileName}) is scheduled for ${new Date(next.scheduledAt).toLocaleString()}.`
                : 'Nothing due — the whole queue is already published.'
        );
        return;
    }

    console.log(`${due.length} pin(s) due${args.dryRun ? ' (dry run)' : ''}.\n`);

    if (!state.boardId && !args.dryRun) {
        const { id, created } = await resolveBoardId(state.board, {
            create: args.createBoard,
            description: `Dark romance pins for Independent by Lark Elwood. ${state.link}`,
        });
        state.boardId = id;
        writeState(args.state, state);
        console.log(`Board "${state.board}" → ${id}${created ? ' (created)' : ''}\n`);
    }

    let published = 0;
    for (const [index, item] of due.entries()) {
        const label = `${item.fileName} — ${item.title.slice(0, 48)}…`;

        if (args.dryRun) {
            console.log(`  → would publish ${label}`);
            continue;
        }

        item.attempts += 1;
        try {
            const pin = await createPin({
                boardId: state.boardId,
                title: item.title,
                description: item.description,
                link: item.link,
                imagePath: path.resolve(ROOT, item.imagePath),
            });
            item.status = 'published';
            item.pinId = pin.id;
            item.publishedAt = new Date().toISOString();
            item.lastError = null;
            published += 1;
            console.log(`  ✓ ${label}  → pin ${pin.id}`);
        } catch (error) {
            // Keep the item pending so the next scheduled run retries it, unless
            // Pinterest rejected the content itself — that will never succeed.
            const permanent = error instanceof PinterestError && error.status >= 400 && error.status < 500 && error.status !== 429;
            item.status = permanent ? 'failed' : 'pending';
            item.lastError = error.message.slice(0, 300);
            console.error(`  ✗ ${label}\n    ${item.lastError}`);
        }

        // Written after every item so a crash or Ctrl-C cannot republish.
        writeState(args.state, state);

        if (index < due.length - 1) {
            await sleep(args.gapMs);
        }
    }

    const remaining = state.items.filter((i) => i.status === 'pending').length;
    const failed = state.items.filter((i) => i.status === 'failed').length;
    console.log(`\n${published} published this run · ${remaining} pending · ${failed} failed`);
    if (failed > 0) {
        process.exitCode = 1;
    }
}

/* ================================================================
   MAIN
================================================================ */

async function main() {
    const args = parseArgs(process.argv.slice(2));

    if (args.mode === 'plan') {
        const existing = readState(args.state);
        if (existing && !args.reset) {
            const publishedCount = existing.items.filter((i) => i.status === 'published').length;
            // --keep lets generate-and-publish-pins be re-run safely: an existing
            // queue is left alone rather than rebuilt into duplicate posts.
            if (args.keep) {
                console.log(
                    `Queue already exists (${publishedCount}/${existing.items.length} published) — keeping it.`
                );
                return;
            }
            throw new Error(
                `A queue already exists at ${path.relative(ROOT, args.state)} (${publishedCount} already published).\n` +
                    `Pass --reset to discard it and rebuild (may republish live pins), or --keep to leave it alone.`
            );
        }
        const state = buildPlan(args);
        writeState(args.state, state);
        console.log(`Queued ${state.items.length} pins at ${args.perDay}/day.\n`);
        printStatus(state);
        console.log(`\nState: ${path.relative(ROOT, args.state)}`);
        console.log(`Next:  npm run pins:publish`);
        return;
    }

    if (args.mode === 'status') {
        const state = readState(args.state);
        if (!state) {
            throw new Error(`No queue at ${path.relative(ROOT, args.state)}. Run: npm run pins:plan`);
        }
        printStatus(state);
        return;
    }

    await run(args);
}

main().catch((error) => {
    console.error(`\n✗ ${error.message}`);
    process.exit(1);
});
