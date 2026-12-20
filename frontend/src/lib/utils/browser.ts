/**
 * Browsers hide `crypto.randomUUID` and `navigator.clipboard` on plain http pages
 * (except localhost), so both need a way to work without them.
 */

/** A random v4 UUID. */
export function newId(): string {
	if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Copies text, returns whether it worked. Call it from a click. */
export async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		// missing or not allowed, use the old way
	}
	const focused = document.activeElement;
	const area = document.createElement('textarea');
	area.value = text;
	area.readOnly = true;
	area.style.position = 'fixed';
	area.style.left = '-9999px';
	// the app turns text selection off in places
	area.style.userSelect = 'text';
	document.body.append(area);
	try {
		area.select();
		return document.execCommand('copy');
	} catch {
		return false;
	} finally {
		area.remove();
		if (focused instanceof HTMLElement) focused.focus();
	}
}

/** The WebSocket address for an http(s) or ws(s) one. A path like `/engine` means the server this page came from. */
export function webSocketUrl(address: string): string {
	const url = typeof location === 'undefined' ? address : new URL(address, location.href).href;
	return url.replace(/^http/, 'ws');
}
