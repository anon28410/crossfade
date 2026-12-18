import { NextResponse } from 'next/server';
import fs from 'fs-extra';
import path from 'path';
import { execFile } from 'child_process';
import util from 'util';
import { getFlacMetadata, parseLabel, sortTracks, analyzeTrackQuality, splitArtists } from '@/lib/utils/audio';
import { AnalysisTrack } from '@/types';

const execFileAsync = util.promisify(execFile);

export async function POST(request: Request) {
    try {
        const { albumPath } = await request.json();

        if (!albumPath || !(await fs.pathExists(albumPath))) {
            return NextResponse.json({ error: 'Invalid album path' }, { status: 400 });
        }

        const files = await fs.readdir(albumPath);
        const flacFiles = files.filter((file) => file.toLowerCase().endsWith('.flac'));

        if (flacFiles.length === 0) {
            return NextResponse.json({ error: 'No FLAC files found' }, { status: 400 });
        }

        const rawTracks: (AnalysisTrack & { size?: number })[] = await Promise.all(
            flacFiles.map(async (file) => {
                const filePath = path.join(albumPath, file);
                try {
                    try {
                        await execFileAsync('ffmpeg', ['-v', 'error', '-i', filePath, '-f', 'null', '-']);
                    } catch {
                        return {
                            filename: file,
                            path: filePath,
                            error: 'Corrupted audio data or length metadata mismatch',
                        };
                    }

                    const stats = await fs.stat(filePath);
                    const metadata = await getFlacMetadata(filePath);
                    return {
                        filename: file,
                        path: filePath,
                        ...metadata,
                        fullPathLength: filePath.length,
                        size: stats.size,
                    };
                } catch {
                    return {
                        filename: file,
                        path: filePath,
                        error: 'Failed to parse metadata',
                    };
                }
            })
        );

        const totalSize = rawTracks.reduce((acc, track) => acc + (track.size || 0), 0);
        const tracks = sortTracks(rawTracks);
        const quality = analyzeTrackQuality(tracks);

        const firstValidTrack = tracks.find((t): t is Extract<AnalysisTrack, { error?: never }> => !('error' in t));

        const label = parseLabel(firstValidTrack?.common?.copyright || 'Unknown Label') || 'Unknown Label';
        const albumArtist = firstValidTrack?.common?.albumartist || firstValidTrack?.common?.artist || '';

        const allArtistsSet = new Set<string>();
        tracks.forEach(t => {
            if ('error' in t) return;
            (t.common?.artists || []).forEach(artist => {
                splitArtists(artist).forEach(p => allArtistsSet.add(p));
            });
        });

        const mainArtistNames = new Set(
            [albumArtist, firstValidTrack?.common?.artist || ''].flatMap(name => splitArtists(name))
        );

        const additionalArtists = Array.from(allArtistsSet).filter(a => !mainArtistNames.has(a));

        const albumMetadata = {
            artist: firstValidTrack?.common?.artist || 'Unknown Artist',
            album: firstValidTrack?.common?.album || 'Unknown Album',
            year: firstValidTrack?.common?.year || (firstValidTrack?.common?.date ? parseInt(firstValidTrack.common.date.split('-')[0]) : undefined),
            upc: firstValidTrack?.common?.barcode,
            label,
            tidalUrl: firstValidTrack?.native?.tidalUrl,
            additionalArtists: additionalArtists.length > 0 ? additionalArtists : undefined,
            releaseType: (() => {
                const name = firstValidTrack?.common?.album?.toLowerCase() || '';
                if (name.includes('live')) return 11;
                if (name.includes('soundtrack') || name.includes('ost')) return 3;

                const validTracks = tracks.filter((t) => !('error' in t)).length;
                if (validTracks === 1) return 9;
                if (validTracks <= 5) return 5;

                return 1;
            })(),
            totalSize,
        };

        return NextResponse.json({
            albumPath,
            metadata: albumMetadata,
            tracks,
            quality: {
                status: quality.status,
                mixed: quality.mixed,
                details: quality.details,
            },
        });
    } catch (error) {
        console.error('Error analyzing album:', error);
        return NextResponse.json({ error: 'Failed to analyze album' }, { status: 500 });
    }
}
