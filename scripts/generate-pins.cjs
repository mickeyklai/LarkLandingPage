#!/usr/bin/env node
/**
 * Pinterest asset generator for "Independent" by Lark Elwood.
 *
 * Renders 20 vertical 1000x1500 (2:3) pins plus a metadata manifest for
 * bulk scheduling. Everything is deterministic: same input, same pixels.
 *
 *   node scripts/generate-pins.cjs
 *   node scripts/generate-pins.cjs --format=jpeg --quality=92
 *   node scripts/generate-pins.cjs --only=1,4,17 --out=out/pins-test
 */

const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');

const ROOT = path.resolve(__dirname, '..');

/* ================================================================
   CONFIG
================================================================ */

const WIDTH = 1000;
const HEIGHT = 1500;

const SITE = 'larkelwood.com';
const DESTINATION_LINK = 'https://larkelwood.com';
const BOARD = 'Independent — Dark Romance Novel';
const EYEBROW = 'INDEPENDENT · DARK ROMANCE';
const CTA = `Read Chapter 1 Free → ${SITE}`;
const FOOTER = 'A NOVEL BY LARK ELWOOD';

const PAD = 86; // side gutter
const TOP_ZONE_END = 250; // below the eyebrow
const BOTTOM_ZONE_START = 1150; // above the CTA badge
const SMOKE_ASSET = path.join(ROOT, 'assets', 'blue-smoke.png');

/**
 * Three skins keep the set from looking like 20 duplicates — Pinterest
 * suppresses near-identical pins from the same domain. Cyan is the site
 * accent (--accent: #00ebff); bone and blood are tonal cousins.
 */
const SKINS = [
    {
        name: 'cyan',
        accent: '#00ebff',
        accentSoft: 'rgba(0, 210, 255, 0.55)',
        glow: 'rgba(0, 160, 210, 0.22)',
        base: ['#0b1620', '#04090f', '#000000'],
    },
    {
        name: 'bone',
        accent: '#d9c7a1',
        accentSoft: 'rgba(217, 199, 161, 0.52)',
        glow: 'rgba(150, 125, 85, 0.20)',
        base: ['#17130e', '#0a0806', '#000000'],
    },
    {
        name: 'blood',
        accent: '#e4455f',
        accentSoft: 'rgba(228, 69, 95, 0.5)',
        glow: 'rgba(150, 30, 50, 0.22)',
        base: ['#1a0b10', '#0b0507', '#000000'],
    },
];

const INK = '#f4f7fa';
const INK_MUTED = 'rgba(206, 219, 232, 0.74)';
const INK_FAINT = 'rgba(176, 193, 211, 0.46)';

/* ================================================================
   FONTS — bundled via @fontsource so output is identical on any machine
================================================================ */

const FONTS = {
    SERIF_BOLD: ['@fontsource/playfair-display', 'playfair-display-latin-700-normal.woff2'],
    SERIF: ['@fontsource/playfair-display', 'playfair-display-latin-400-normal.woff2'],
    SERIF_ITALIC: ['@fontsource/playfair-display', 'playfair-display-latin-400-italic.woff2'],
    SANS: ['@fontsource/inter', 'inter-latin-500-normal.woff2'],
    SANS_BOLD: ['@fontsource/inter', 'inter-latin-600-normal.woff2'],
};

function registerFonts() {
    for (const [alias, [pkg, file]] of Object.entries(FONTS)) {
        const file_path = path.join(ROOT, 'node_modules', pkg, 'files', file);
        if (!fs.existsSync(file_path)) {
            throw new Error(
                `Missing font ${file}. Run: npm install -D @fontsource/playfair-display @fontsource/inter`
            );
        }
        GlobalFonts.registerFromPath(file_path, alias);
    }
}

const serif = (size) => `${size}px SERIF_BOLD`;
const serifItalic = (size) => `${size}px SERIF_ITALIC`;
const sans = (size) => `${size}px SANS`;
const sansBold = (size) => `${size}px SANS_BOLD`;

/* ================================================================
   PIN CONTENT
================================================================ */

const PINS = [
    {
        id: 1,
        hookType: 'quote',
        text: "I wasn't his type. I was his target.",
        title: 'Dark Romance Book Recommendations | Morally Grey Hero, Obsessive Alpha',
        description:
            'A dark contemporary romance where the hero decides she belongs to him before she ever learns his name. Morally grey hero, possessive obsession, dual POV — read chapter 1 free at larkelwood.com.',
    },
    {
        id: 2,
        hookType: 'quote',
        text: 'She built her life on discipline. He built his on getting exactly what he wants.',
        title: 'Enemies to Lovers Dark Romance Books | Possessive Billionaire Antihero',
        description:
            'She negotiated for her independence; he negotiates for a living, and he never loses. If you love control-freak heroes and slow-burn tension that detonates, start chapter 1 free at larkelwood.com.',
    },
    {
        id: 3,
        hookType: 'quote',
        text: 'He doesn\u2019t chase. He acquires. And he has never lost anything he decided was his.',
        title: 'Possessive Romance Quotes | Dark Romance Books with Obsessed Heroes',
        description:
            'Independent is a dark romance about a man who treats love like an acquisition and a woman who refuses to be inventory. Obsessive hero, touch her and die, HEA guaranteed — chapter 1 is free at larkelwood.com.',
    },
    {
        id: 4,
        hookType: 'quote',
        text: "The most dangerous part isn\u2019t his obsession. It\u2019s the way she\u2019s starting to respond.",
        title: 'Obsessive Love Dark Romance | Morally Grey Hero Book Recommendation',
        description:
            'The real threat was never how far he would go — it was how much she liked it. A dark romance debut with dual POV, forced proximity, and explicit open-door spice. Read chapter 1 free at larkelwood.com.',
    },
    {
        id: 5,
        hookType: 'tropes',
        text: 'Morally Grey Hero · Touch Her and Die · Enemies to Lovers · Dual POV · Possessive Alpha',
        title: 'Dark Romance Tropes Checklist | Morally Grey Hero & Touch Her and Die',
        description:
            'Every trope on your dark romance auto-buy list, stacked into one debut novel. If morally grey heroes and possessive alphas are your whole personality, read chapter 1 free at larkelwood.com.',
    },
    {
        id: 6,
        hookType: 'comp',
        text: 'If you finish books at 2 AM staring at the ceiling because the hero is unhinged\u2026 this is for you.',
        title: 'Dark Romance Books for Readers Who Love Unhinged Heroes | Spicy Reads',
        description:
            'For the readers who lose sleep over a hero who should absolutely not be this appealing. Independent is a dark contemporary romance with obsession, dual POV, and a guaranteed HEA — chapter 1 free at larkelwood.com.',
    },
    {
        id: 7,
        hookType: 'quote',
        text: 'Everyone warned her about him. No one warned him about her.',
        title: 'Strong Heroine Dark Romance | Enemies to Lovers Book Recommendations',
        description:
            'She is not a damsel and he is not a hero, which is exactly why they ruin each other so beautifully. Dark romance with a spine-of-steel heroine and an obsessed antihero — read chapter 1 free at larkelwood.com.',
    },
    {
        id: 8,
        hookType: 'quote',
        text: 'He learned her routine before he learned her name.',
        title: 'Obsessed Hero Dark Romance Books | Possessive Alpha Male Romance',
        description:
            'Independent opens with a man who studies her like a problem he intends to solve. Possessive obsession, workplace enemies, and explicit slow-burn spice — chapter 1 is free at larkelwood.com.',
    },
    {
        id: 9,
        hookType: 'tropes',
        text: 'Obsessive Love Interest · Forced Proximity · Slow Burn to Explosive · Only One Bed · HEA Guaranteed',
        title: 'Forced Proximity Dark Romance | Only One Bed & Obsessive Love Interest',
        description:
            'Forced proximity, one bed, and a hero who has already decided how this ends. A dark romance debut with explosive slow burn and a guaranteed happily ever after — read chapter 1 free at larkelwood.com.',
    },
    {
        id: 10,
        hookType: 'quote',
        text: 'She told him no. He smiled like a man who has never once been told no twice.',
        title: 'Morally Grey Hero Romance | Dark Contemporary Romance Books to Read',
        description:
            'He hears no as an opening offer, and she has spent her whole life refusing to be negotiated with. Morally grey hero, enemies to lovers, dual POV — start chapter 1 free at larkelwood.com.',
    },
    {
        id: 11,
        hookType: 'quote',
        text: 'Independence is the only thing she has never put up for sale. He is a man who closes deals.',
        title: 'Billionaire Dark Romance Books | Power Imbalance & Possessive Hero',
        description:
            'A woman whose freedom is non-negotiable meets a man whose entire life is leverage. Dark contemporary romance with power imbalance, obsession, and open-door heat — chapter 1 free at larkelwood.com.',
    },
    {
        id: 12,
        hookType: 'comp',
        text: 'For readers who highlight the villain\u2019s lines and root for him anyway.',
        title: 'Dark Romance Book Recommendations for Villain Lovers | Antihero Romance',
        description:
            'If your Kindle highlights are all the morally bankrupt hero, Independent was written for you. Dark romance with an antihero you should not be defending, dual POV, and a guaranteed HEA at larkelwood.com.',
    },
    {
        id: 13,
        hookType: 'quote',
        text: 'He didn\u2019t ruin her. He just stopped letting her pretend she wanted to be saved.',
        title: 'Dark Romance Quotes | Obsessive Hero & Morally Grey Love Interest',
        description:
            'The most dangerous thing he ever did was tell her the truth about what she wanted. A dark romance debut with obsession, dual POV, and explicit spice — read chapter 1 free at larkelwood.com.',
    },
    {
        id: 14,
        hookType: 'tropes',
        text: 'Billionaire Antihero · She\u2019s Off Limits · Jealous and Unhinged · Praise Kink · Dual POV',
        title: 'Spicy Dark Romance Tropes | Jealous Possessive Hero & Praise Kink',
        description:
            'An off-limits heroine, a jealous antihero, and a slow burn that stops being slow very fast. Independent is an adult dark romance with explicit open-door scenes — chapter 1 is free at larkelwood.com.',
    },
    {
        id: 15,
        hookType: 'quote',
        text: 'She wanted one night. He wrote her into a five-year plan.',
        title: 'Possessive Romance Books | One Night Turns Obsession, Dark Romance',
        description:
            'She thought she was getting a clean exit; he was already drafting the rest of her life. Dark romance with a possessive alpha, forced proximity, and dual POV — read chapter 1 free at larkelwood.com.',
    },
    {
        id: 16,
        hookType: 'quote',
        text: 'The worst part is how safe she feels beside the most dangerous man in the room.',
        title: 'Dark Romance Books with Protective Possessive Heroes | Touch Her and Die',
        description:
            'He is the threat and the shelter, and she stopped being able to tell the difference. Touch her and die, morally grey hero, guaranteed HEA — start chapter 1 free at larkelwood.com.',
    },
    {
        id: 17,
        hookType: 'tropes',
        text: 'Workplace Enemies · Power Imbalance · Grumpy and Obsessed · Touch Her and Die · Open Door Spice',
        title: 'Workplace Enemies to Lovers Dark Romance | Grumpy Obsessed Hero',
        description:
            'Office enemies, a brutal power imbalance, and a hero who would torch the company for her. Adult dark romance with explicit open-door spice and dual POV — read chapter 1 free at larkelwood.com.',
    },
    {
        id: 18,
        hookType: 'quote',
        text: 'You can\u2019t own me.\n\u2014 I already do. You simply haven\u2019t read the paperwork.',
        title: 'Dark Romance Dialogue | Possessive Alpha & Morally Grey Hero Quotes',
        description:
            'One line of dialogue that tells you exactly what kind of book this is. Independent is a dark contemporary romance with a possessive antihero and a heroine who fights back — chapter 1 free at larkelwood.com.',
    },
    {
        id: 19,
        hookType: 'quote',
        text: 'He gave her an exit. He simply made sure she would never want to use it.',
        title: 'Obsession Dark Romance Books | Morally Grey Hero Recommendations',
        description:
            'The cage was never locked, which is somehow so much worse. A dark romance debut about obsession, consent, and wanting the wrong man on purpose — read chapter 1 free at larkelwood.com.',
    },
    {
        id: 20,
        hookType: 'comp',
        text: 'If \u201Che would burn the world for her\u201D is your entire personality \u2014 start here.',
        title: 'Dark Romance Book Recommendations 2026 | Obsessive Devoted Alpha Hero',
        description:
            'For readers whose favorite trope is a man with no limits where she is concerned. Independent is an adult dark romance with obsession, dual POV, and a guaranteed happily ever after at larkelwood.com.',
    },
];

/* ================================================================
   TEXT HELPERS
================================================================ */

function wrapText(ctx, text, maxWidth) {
    const lines = [];
    for (const paragraph of text.split('\n')) {
        const words = paragraph.split(/\s+/).filter(Boolean);
        let line = '';
        for (const word of words) {
            const next = line ? `${line} ${word}` : word;
            if (line && ctx.measureText(next).width > maxWidth) {
                lines.push(line);
                line = word;
            } else {
                line = next;
            }
        }
        if (line) lines.push(line);
    }
    return lines;
}

/**
 * Largest font size whose wrapped block still fits the box. Binary search
 * instead of stepping down by 1 so the 20-pin run stays fast.
 */
function fitText(ctx, text, { maxWidth, maxHeight, lineHeight, font, min = 28, max = 120 }) {
    let best = { size: min, lines: [text] };
    let lo = min;
    let hi = max;
    while (lo <= hi) {
        const size = Math.floor((lo + hi) / 2);
        ctx.font = font(size);
        const lines = wrapText(ctx, text, maxWidth);
        const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
        const fits = widest <= maxWidth && lines.length * size * lineHeight <= maxHeight;
        if (fits) {
            best = { size, lines };
            lo = size + 1;
        } else {
            hi = size - 1;
        }
    }
    ctx.font = font(best.size);
    return best;
}

function trackedWidth(ctx, text, tracking) {
    const chars = [...text];
    return (
        chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) +
        tracking * Math.max(0, chars.length - 1)
    );
}

/** Canvas has no letter-spacing, so draw glyph by glyph. */
function drawTracked(ctx, text, centerX, baselineY, tracking) {
    const chars = [...text];
    let x = centerX - trackedWidth(ctx, text, tracking) / 2;
    const align = ctx.textAlign;
    ctx.textAlign = 'left';
    for (const ch of chars) {
        ctx.fillText(ch, x, baselineY);
        x += ctx.measureText(ch).width + tracking;
    }
    ctx.textAlign = align;
    return trackedWidth(ctx, text, tracking);
}

function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

/* ================================================================
   BACKGROUND LAYERS
================================================================ */

/** Deterministic PRNG so grain is identical between runs. */
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const grainCache = new Map();

function grainLayer(seed) {
    if (grainCache.has(seed)) return grainCache.get(seed);
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(WIDTH, HEIGHT);
    const random = mulberry32(seed);
    for (let i = 0; i < image.data.length; i += 4) {
        const v = 110 + random() * 145;
        image.data[i] = v;
        image.data[i + 1] = v;
        image.data[i + 2] = v;
        image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    grainCache.set(seed, canvas);
    return canvas;
}

const smokeCache = new Map();

/**
 * Recolors the site's smoke asset to the skin accent while keeping its
 * luminance and alpha, so one PNG serves all three skins.
 */
function tintedSmoke(image, color) {
    if (smokeCache.has(color)) return smokeCache.get(color);
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, image.width, image.height);
    ctx.globalCompositeOperation = 'luminosity';
    ctx.drawImage(image, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(image, 0, 0);
    smokeCache.set(color, canvas);
    return canvas;
}

function drawBackground(ctx, skin, seed, smoke) {
    const base = ctx.createLinearGradient(0, 0, WIDTH * 0.35, HEIGHT);
    base.addColorStop(0, skin.base[0]);
    base.addColorStop(0.55, skin.base[1]);
    base.addColorStop(1, skin.base[2]);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Accent bloom behind the headline.
    const bloom = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.34, 0, WIDTH / 2, HEIGHT * 0.34, WIDTH * 0.82);
    bloom.addColorStop(0, skin.glow);
    bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (smoke) {
        const tinted = tintedSmoke(smoke, skin.accent);
        const scale = (WIDTH * 1.5) / tinted.width;
        const w = tinted.width * scale;
        const h = tinted.height * scale;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.17;
        ctx.drawImage(tinted, (WIDTH - w) / 2, HEIGHT * 0.58, w, h);
        ctx.globalAlpha = 0.1;
        ctx.translate(WIDTH / 2, HEIGHT * 0.2);
        ctx.rotate(Math.PI);
        ctx.drawImage(tinted, -w / 2, -h * 0.55, w, h);
        ctx.restore();
    }

    // Film grain keeps the flat gradient from banding on Pinterest's CDN.
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.045;
    ctx.drawImage(grainLayer(seed), 0, 0);
    ctx.restore();

    // Vignette.
    const vignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.22, WIDTH / 2, HEIGHT / 2, HEIGHT * 0.72);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Hairline frame.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 34, WIDTH - 68, HEIGHT - 68);
    ctx.strokeStyle = skin.accentSoft;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(34, 34);
    ctx.lineTo(34 + 70, 34);
    ctx.moveTo(WIDTH - 34, HEIGHT - 34);
    ctx.lineTo(WIDTH - 34 - 70, HEIGHT - 34);
    ctx.stroke();
}

/* ================================================================
   FOREGROUND BLOCKS
================================================================ */

function drawEyebrow(ctx, skin) {
    const y = 150;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = sansBold(21);
    ctx.fillStyle = skin.accent;
    const width = drawTracked(ctx, EYEBROW, WIDTH / 2, y, 5.5);

    ctx.strokeStyle = skin.accentSoft;
    ctx.lineWidth = 1.5;
    const gap = 28;
    const ruleLength = 74;
    const left = WIDTH / 2 - width / 2 - gap;
    const right = WIDTH / 2 + width / 2 + gap;
    ctx.beginPath();
    ctx.moveTo(left - ruleLength, y - 7);
    ctx.lineTo(left, y - 7);
    ctx.moveTo(right, y - 7);
    ctx.lineTo(right + ruleLength, y - 7);
    ctx.stroke();
}

function withGlow(ctx, color, blur, draw) {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    draw();
    ctx.restore();
}

function drawOrnament(ctx, skin, y) {
    const half = 54;
    ctx.strokeStyle = skin.accentSoft;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(WIDTH / 2 - half - 26, y);
    ctx.lineTo(WIDTH / 2 - 14, y);
    ctx.moveTo(WIDTH / 2 + 14, y);
    ctx.lineTo(WIDTH / 2 + half + 26, y);
    ctx.stroke();

    ctx.fillStyle = skin.accent;
    ctx.save();
    ctx.translate(WIDTH / 2, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
}

function drawQuote(ctx, pin, skin) {
    const boxTop = TOP_ZONE_END + 40;
    const boxBottom = BOTTOM_ZONE_START - 40;
    const lineHeight = 1.21;
    const { size, lines } = fitText(ctx, pin.text, {
        maxWidth: WIDTH - PAD * 2,
        maxHeight: boxBottom - boxTop - 150,
        lineHeight,
        font: serif,
        min: 44,
        max: 104,
    });

    const blockHeight = lines.length * size * lineHeight;
    const centerY = (boxTop + boxBottom) / 2;
    let y = centerY - blockHeight / 2 + size * 0.82;

    // Oversized quotation mark, bled into the background.
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = serif(260);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.fillText('\u201C', WIDTH / 2, centerY - blockHeight / 2 + 42);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = serif(size);
    for (const line of lines) {
        withGlow(ctx, 'rgba(0, 0, 0, 0.85)', 24, () => {
            ctx.fillStyle = INK;
            ctx.fillText(line, WIDTH / 2, y);
        });
        y += size * lineHeight;
    }

    drawOrnament(ctx, skin, y - size * lineHeight + size * 0.52 + 54);
}

function drawTropes(ctx, pin, skin) {
    const items = pin.text
        .split('·')
        .map((s) => s.trim())
        .filter(Boolean);

    const boxTop = TOP_ZONE_END + 30;
    const boxBottom = BOTTOM_ZONE_START - 30;
    const label = 'THE TROPE STACK';

    const rowGap = 26;
    let size = 66;
    let rows = [];
    // Shrink until every trope fits on one line and the stack fits the box.
    for (; size >= 30; size -= 2) {
        ctx.font = serif(size);
        rows = items.map((item) => wrapText(ctx, item, WIDTH - PAD * 2 - 80));
        const lineCount = rows.reduce((n, r) => n + r.length, 0);
        const height = lineCount * size * 1.16 + (items.length - 1) * rowGap;
        if (rows.every((r) => r.length === 1) && height <= boxBottom - boxTop - 140) break;
    }

    const lineCount = rows.reduce((n, r) => n + r.length, 0);
    const blockHeight = lineCount * size * 1.16 + (items.length - 1) * rowGap;
    const centerY = (boxTop + boxBottom) / 2 + 42;
    let y = centerY - blockHeight / 2 + size * 0.8;

    ctx.textAlign = 'center';
    ctx.font = sansBold(20);
    ctx.fillStyle = skin.accent;
    drawTracked(ctx, label, WIDTH / 2, centerY - blockHeight / 2 - 58, 6);

    for (const row of rows) {
        for (const line of row) {
            ctx.font = serif(size);
            ctx.fillStyle = INK;
            withGlow(ctx, 'rgba(0, 0, 0, 0.8)', 20, () => {
                ctx.fillText(line, WIDTH / 2, y);
            });

            // Accent dot markers flanking each trope.
            const halfWidth = ctx.measureText(line).width / 2;
            ctx.fillStyle = skin.accentSoft;
            for (const dx of [-halfWidth - 30, halfWidth + 30]) {
                ctx.beginPath();
                ctx.arc(WIDTH / 2 + dx, y - size * 0.3, 4, 0, Math.PI * 2);
                ctx.fill();
            }
            y += size * 1.16;
        }
        y += rowGap;
    }
}

function drawComp(ctx, pin, skin) {
    const boxTop = TOP_ZONE_END + 40;
    const boxBottom = BOTTOM_ZONE_START - 40;
    const lineHeight = 1.26;
    const { size, lines } = fitText(ctx, pin.text, {
        maxWidth: WIDTH - PAD * 2 - 20,
        maxHeight: boxBottom - boxTop - 170,
        lineHeight,
        font: serifItalic,
        min: 40,
        max: 86,
    });

    const blockHeight = lines.length * size * lineHeight;
    const centerY = (boxTop + boxBottom) / 2 + 14;
    let y = centerY - blockHeight / 2 + size * 0.8;

    ctx.textAlign = 'center';
    ctx.font = sansBold(20);
    ctx.fillStyle = skin.accent;
    drawTracked(ctx, 'IS THIS BOOK FOR YOU?', WIDTH / 2, centerY - blockHeight / 2 - 72, 6);

    ctx.font = serifItalic(size);
    for (const line of lines) {
        withGlow(ctx, 'rgba(0, 0, 0, 0.8)', 22, () => {
            ctx.fillStyle = INK;
            ctx.fillText(line, WIDTH / 2, y);
        });
        y += size * lineHeight;
    }

    drawOrnament(ctx, skin, y - size * lineHeight + size * 0.5 + 56);
}

function drawCta(ctx, skin) {
    const height = 104;
    const top = 1196;
    ctx.font = sansBold(29);
    const textWidth = trackedWidth(ctx, CTA, 0.4);
    const width = Math.min(WIDTH - PAD * 2, textWidth + 92);
    const left = (WIDTH - width) / 2;

    ctx.save();
    roundRect(ctx, left, top, width, height, 54);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.shadowColor = skin.glow;
    ctx.shadowBlur = 34;
    ctx.strokeStyle = skin.accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK;
    ctx.font = sansBold(29);
    ctx.fillText(CTA, WIDTH / 2, top + height / 2 + 1);
    ctx.textBaseline = 'alphabetic';
}

function drawFooter(ctx) {
    ctx.font = sans(20);
    ctx.fillStyle = INK_FAINT;
    drawTracked(ctx, FOOTER, WIDTH / 2, 1392, 5);
}

const RENDERERS = { quote: drawQuote, tropes: drawTropes, comp: drawComp };

function renderPin(pin, smoke) {
    const skin = SKINS[(pin.id - 1) % SKINS.length];
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');

    drawBackground(ctx, skin, pin.id * 7919, smoke);
    drawEyebrow(ctx, skin);

    const render = RENDERERS[pin.hookType];
    if (!render) throw new Error(`Pin ${pin.id}: unknown hookType "${pin.hookType}"`);
    render(ctx, pin, skin);

    drawCta(ctx, skin);
    drawFooter(ctx);

    return canvas;
}

/* ================================================================
   MANIFEST
================================================================ */

function toCsv(rows) {
    const headers = ['file_name', 'pin_title', 'pin_description', 'destination_link', 'target_board'];
    const escape = (value) => `"${String(value).replace(/"/g, '""')}"`;
    return [
        headers.join(','),
        ...rows.map((row) =>
            [row.fileName, row.title, row.description, row.link, row.board].map(escape).join(',')
        ),
    ].join('\n');
}

/* ================================================================
   CLI
================================================================ */

function parseArgs(argv) {
    const args = { out: 'out/pins', format: 'png', quality: 92, only: null };
    for (const arg of argv) {
        const [key, value = ''] = arg.replace(/^--/, '').split('=');
        if (key === 'out') args.out = value;
        else if (key === 'format') args.format = value.toLowerCase() === 'jpg' ? 'jpeg' : value.toLowerCase();
        else if (key === 'quality') args.quality = Number(value);
        else if (key === 'only') args.only = new Set(value.split(',').map(Number));
        else throw new Error(`Unknown flag: --${key}`);
    }
    if (!['png', 'jpeg'].includes(args.format)) throw new Error('--format must be png or jpeg');
    return args;
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    registerFonts();

    const outDir = path.resolve(ROOT, args.out);
    fs.mkdirSync(outDir, { recursive: true });

    const smoke = fs.existsSync(SMOKE_ASSET) ? await loadImage(SMOKE_ASSET) : null;
    if (!smoke) console.warn(`! smoke texture not found at ${SMOKE_ASSET} — rendering without it`);

    const ext = args.format === 'jpeg' ? 'jpg' : 'png';
    const selected = PINS.filter((pin) => !args.only || args.only.has(pin.id));
    const manifest = [];

    for (const pin of selected) {
        const fileName = `pin-${String(pin.id).padStart(2, '0')}.${ext}`;
        const canvas = renderPin(pin, smoke);
        const buffer =
            args.format === 'jpeg' ? await canvas.encode('jpeg', args.quality) : await canvas.encode('png');
        fs.writeFileSync(path.join(outDir, fileName), buffer);

        manifest.push({
            fileName,
            id: pin.id,
            hookType: pin.hookType,
            title: pin.title,
            description: pin.description,
            text: pin.text,
            link: DESTINATION_LINK,
            board: BOARD,
        });
        console.log(`✓ ${fileName}  ${(buffer.length / 1024).toFixed(0)} KB  ${pin.hookType}`);
    }

    // A partial run would clobber the full manifest with a one-row file.
    if (args.only) {
        console.log(`\n${manifest.length} pin(s) written to ${path.relative(ROOT, outDir)}/ (manifest left untouched)`);
        return;
    }

    fs.writeFileSync(
        path.join(outDir, 'pins-metadata.json'),
        `${JSON.stringify({ board: BOARD, link: DESTINATION_LINK, generatedAt: new Date().toISOString(), pins: manifest }, null, 2)}\n`
    );
    fs.writeFileSync(path.join(outDir, 'pins-metadata.csv'), `${toCsv(manifest)}\n`);

    console.log(`\n${manifest.length} pins + metadata written to ${path.relative(ROOT, outDir)}/`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
