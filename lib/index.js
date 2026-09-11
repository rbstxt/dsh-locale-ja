/**
 * Host half of the DSH Japanese language pack.
 *
 * A `dsh.client` package is dual-face: the host half only has to be an ordinary
 * Loader row so that `@deepseek-ai/dsh-client-modules` can resolve its
 * package.json, see the `dsh.client` declaration, and compose the browser
 * bundle into `window.__DSH_BOOT__`. All of the pack's behaviour lives in the
 * browser half (`lib/client.js`), which registers the `ja` locale with
 * `@deepseek-ai/dsh-client-locale`.
 *
 * Registering nothing host-side is deliberate: the locale catalog, the
 * dictionaries, and the settings row are all browser concerns, and a host row
 * that provided services would leak this pack into the model-facing plane.
 *
 * @module dsh-locale-ja
 */

/** Cordis plugin name, shown in the Loader entry tree. */
export const name = 'dsh-locale-ja';

/**
 * Activate the host half. Empty on purpose: the client half carries the whole
 * language pack, and this module exists only so the package is a resolvable
 * Loader row with a `dsh.client` declaration.
 */
export function apply() {}
