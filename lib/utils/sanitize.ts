export function sanitizeName(name: string): string {
    return sanitizeAlbumName(name);
}

export function sanitizeAlbumName(name: string): string {
    let clean = name.replace(/\s*\/\s*/g, ', ');
    clean = clean.replace(/&/g, 'and');

    // Re-normalize to NFC after stripping combining marks so Hangul stays composed.
    clean = clean.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");

    const allowed = /[^a-zA-Z0-9 \-_.\[\](),+\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFFEF]/gu;
    clean = clean.replace(allowed, '');
    clean = clean.replace(/\s+/g, ' ');

    return clean.trim();
}
