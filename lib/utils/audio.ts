import { parseFile } from 'music-metadata';
import path from 'path';
import { AnalysisTrack, AudioMetadata } from '@/types';

export async function getFlacMetadata(filePath: string): Promise<AudioMetadata> {
    try {
        const metadata = await parseFile(filePath);

        let tidalUrl: string | undefined;
        if (metadata.native?.vorbis) {
            const urlTag = metadata.native.vorbis.find(tag => tag.id === 'URL');
            if (urlTag) {
                tidalUrl = String(urlTag.value);
            }
        }

        const filename = path.basename(filePath);
        let diskNo = metadata.common.disk?.no;
        let trackNo = metadata.common.track?.no;

        const multiDiscMatch = filename.match(/^(\d+)-(\d+)\b/);
        if (multiDiscMatch) {
            if (!diskNo) diskNo = parseInt(multiDiscMatch[1], 10);
            if (!trackNo) trackNo = parseInt(multiDiscMatch[2], 10);
        }

        return {
            format: {
                sampleRate: metadata.format.sampleRate,
                bitsPerSample: metadata.format.bitsPerSample,
                duration: metadata.format.duration,
                bitrate: metadata.format.bitrate,
            },
            common: {
                title: metadata.common.title,
                artist: metadata.common.artist,
                album: metadata.common.album,
                track: {
                    no: trackNo ?? metadata.common.track?.no ?? null,
                    of: metadata.common.track?.of ?? null,
                },
                disk: {
                    no: diskNo ?? metadata.common.disk?.no ?? null,
                    of: metadata.common.disk?.of ?? null,
                },
                year: metadata.common.year,
                date: metadata.common.date,
                copyright: metadata.common.copyright,
                barcode: (metadata.native?.vorbis?.find(tag => tag.id === 'UPC')?.value as string) || metadata.common.barcode,
                artists: metadata.common.artists,
                albumartist: metadata.common.albumartist,
            },
            native: {
                tidalUrl,
            },
        };
    } catch (error) {
        console.error(`Error parsing metadata for ${filePath}:`, error);
        throw error;
    }
}

export function sortTracks<T extends AnalysisTrack>(tracks: T[]): T[] {
    return [...tracks].sort((a, b) => {
        if ('error' in a || 'error' in b) return 0;
        const discA = a.common?.disk?.no ?? 1;
        const discB = b.common?.disk?.no ?? 1;
        if (discA !== discB) return discA - discB;

        const trackA = a.common?.track?.no ?? 0;
        const trackB = b.common?.track?.no ?? 0;
        if (trackA && trackB) return trackA - trackB;
        return a.filename.localeCompare(b.filename);
    });
}

export function analyzeTrackQuality(tracks: AnalysisTrack[]) {
    let isHiRes = true;
    let mixed = false;
    let details = '';

    const sampleRates = new Set<number>();
    const bitDepths = new Set<number>();

    for (const track of tracks) {
        if ('error' in track) continue;
        const sr = track.format?.sampleRate;
        const bd = track.format?.bitsPerSample;

        if (sr) sampleRates.add(sr);
        if (bd) bitDepths.add(bd);
        if (!sr || sr < 48000 || !bd || bd < 24) {
            isHiRes = false;
        }
    }

    const discNumbers = new Set(
        tracks.map(t => ('error' in t ? 1 : (t.common?.disk?.no || 1)))
    );
    const isMultiDisc = discNumbers.size > 1 || Array.from(discNumbers).some(d => d > 1);

    if (sampleRates.size > 1 || bitDepths.size > 1) {
        mixed = true;
        const header = `NOTE: Mixed formats. Sample Rates: ${Array.from(sampleRates).join(', ')} Hz. Bit Depths: ${Array.from(bitDepths).join(', ')} bit.`;
        const perTrack = tracks.map(t => {
            if ('error' in t) return `${t.filename}: Error`;
            const discNo = t.common?.disk?.no || 1;
            const trackNo = t.common?.track?.no;
            let trackStr = trackNo !== undefined && trackNo !== null ? String(trackNo).padStart(2, '0') : '?';
            if (isMultiDisc) {
                trackStr = `${discNo}-${trackStr}`;
            }
            return `Track ${trackStr}: ${t.format?.bitsPerSample}bit / ${t.format?.sampleRate}Hz`;
        }).join('\n');

        details = `${header}\n${perTrack}`;
    }

    let status: string;
    if (tracks.some(t => 'error' in t)) {
        status = 'CORRUPT';
    } else if (mixed) {
        status = 'MIXED';
    } else if (isHiRes) {
        status = 'HI-RES';
    } else if (sampleRates.has(44100) && bitDepths.has(16) && sampleRates.size === 1 && bitDepths.size === 1) {
        status = 'LOSSLESS';
    } else {
        status = `OTHER (${Array.from(bitDepths)[0]}bit / ${Array.from(sampleRates)[0]}Hz)`;
    }

    return { status, mixed, details, isMultiDisc, sampleRates, bitDepths };
}

export function splitArtists(artistString: string, delimiter: RegExp = /,\s+|&|\s+\/\s+/): string[] {
    return artistString.split(delimiter).map(a => a.trim()).filter(a => a.length > 0);
}

export function parseLabel(rawLabel: string): string {
    let label = rawLabel;

    const labelCleaners = [
        (l: string) => l.replace(/(\(c\)|\(p\)|\u00A9|\u2117)?\s*\b(19|20)\d{2}\b\s*/gi, '').trim(),
        (l: string) => l.replace(/^(\(c\)|\(p\)|\u00A9|\u2117|\s)+/gi, '').replace(/(\(c\)|\(p\)|\u00A9|\u2117|\s)+$/gi, '').trim(),
        (l: string) => {
            const match = l.match(/under exclusive license to\s+(.*)/i);
            return match ? match[1].trim() : l;
        },
        (l: string) => {
            const match = l.match(/exclusively distributed by\s+(.*)/i);
            return match ? match[1].trim() : l;
        },
        (l: string) => {
            const match = l.match(/sob licen[çc]a exclusiva de\s+(.*)/i);
            return match ? match[1].trim() : l;
        },
        (l: string) => {
            const match = l.match(/(.*)\s+under license to/i);
            return match ? match[1].trim().replace(/,$/, '').trim() : l;
        },
        (l: string) => {
            const match = l.match(/(.*), a division of/i);
            return match ? match[1].trim() : l;
        },
    ];

    for (const cleaner of labelCleaners) {
        label = cleaner(label);
    }

    if (label.includes("Records DK")) {
        return "";
    }

    return label;
}
