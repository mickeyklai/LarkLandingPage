'use strict';

const { createClient } = require('@sanity/client');

/**
 * Shared Sanity client for Netlify functions.
 * Set SANITY_PROJECT_ID in Netlify (and locally for `netlify dev`).
 * Optional: SANITY_DATASET (default: production), SANITY_API_VERSION, SANITY_USE_CDN (default: true; set to
 * "false" to read the Content API without the CDN for fresher drafts/publishes). Per-call override: getSanityClient({ useCdn: false }).
 *
 * Expected document type: `post` with fields aligned with Sanity blog schemas:
 * - title (string)
 * - slug (slug)
 * - publishedAt (datetime, optional)
 * - excerpt (text, optional)
 * - body (array of Portable Text blocks, optional)
 * - seo fields from Studio: seoTitle, seoDescription, seoSnippet, keywords, relatedAuthorsBooks, targetTrope, seoImage, noindex
 */
function getSanityClient(options = {}) {
    const projectId = process.env.SANITY_PROJECT_ID;
    if (!projectId || String(projectId).trim() === '') {
        throw new Error('SANITY_PROJECT_ID is not set');
    }

    const useCdn =
        typeof options.useCdn === 'boolean'
            ? options.useCdn
            : process.env.SANITY_USE_CDN !== 'false';

    const client = createClient({
        projectId: String(projectId).trim(),
        dataset: process.env.SANITY_DATASET || 'production',
        apiVersion: process.env.SANITY_API_VERSION || '2024-01-01',
        useCdn,
    });
    const rawFetch = client.fetch.bind(client);
    client.fetch = (...args) => rawFetch(...args).then(stripDashes);
    return client;
}

/** Em/en dashes read as machine-written; swap them for plain punctuation in everything we serve. */
function stripDashString(s) {
    return s
        .replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, '$1 to $2')
        .replace(/\s*[\u2013\u2014]\s*/g, ', ')
        .replace(/,\s*([,.;:!?])/g, '$1')
        .replace(/^,\s*/, '');
}

function stripDashes(value) {
    if (typeof value === 'string') return stripDashString(value);
    if (Array.isArray(value)) return value.map(stripDashes);
    if (value && typeof value === 'object') {
        const out = {};
        for (const k of Object.keys(value)) out[k] = stripDashes(value[k]);
        return out;
    }
    return value;
}

module.exports = { getSanityClient, stripDashes };
