import { NextResponse } from 'next/server';
import fs from 'fs-extra';
import path from 'path';
import { getFlacMetadata, parseLabel, sortTracks, analyzeTrackQuality, splitArtists } from '@/lib/utils/audio';
import { AnalysisTrack } from '@/types';

// Preserve '&' inside artist names for RED metadata splitting.
const RED_ARTIST_DELIMITER = /,\s+|\s+\/\s+|;\s+/;

export async function POST(request: Request) {
    try {
        const { albumPath, releaseType } = await request.json();

        if (!albumPath || !(await fs.pathExists(albumPath))) {
            return NextResponse.json({ error: 'Invalid album path' }, { status: 400 });
        }

        const files = await fs.readdir(albumPath);
        const flacFiles = files.filter((file) => file.toLowerCase().endsWith('.flac'));

        if (flacFiles.length === 0) {
            return NextResponse.json({ error: 'No FLAC files found' }, { status: 400 });
        }

        const rawTracks: AnalysisTrack[] = await Promise.all(
            flacFiles.map(async (file) => {
                const filePath = path.join(albumPath, file);
                const metadata = await getFlacMetadata(filePath);
                return {
                    filename: file,
                    path: filePath,
                    ...metadata,
                };
            })
        );

        const tracks = sortTracks(rawTracks);
        const { mixed, details, isMultiDisc, bitDepths } = analyzeTrackQuality(tracks);

        const firstTrack = tracks.find((t): t is Extract<AnalysisTrack, { error?: never }> => !('error' in t));
        if (!firstTrack) {
            return NextResponse.json({ error: 'No valid tracks found' }, { status: 400 });
        }

        const albumName = firstTrack.common?.album || 'Unknown Album';
        const year = firstTrack.common?.year
            || (firstTrack.common?.date ? parseInt(firstTrack.common.date.split('-')[0]) : new Date().getFullYear());
        const label = parseLabel(firstTrack.common?.copyright || '');
        const upc = firstTrack.native?.vorbis?.find(tag => tag.id === 'UPC')?.value || firstTrack.common?.barcode || '';

        const artistCounts = new Map<string, number>();
        const allUniqueArtists = new Set<string>();

        tracks.forEach(t => {
            if ('error' in t) return;
            let trackArtists: string[] = [];
            if (t.common?.artists) {
                t.common.artists.forEach((a: string) => trackArtists.push(...splitArtists(a, RED_ARTIST_DELIMITER)));
            } else if (t.common?.artist) {
                trackArtists = splitArtists(t.common.artist, RED_ARTIST_DELIMITER);
            }

            trackArtists.forEach(a => {
                allUniqueArtists.add(a);
                artistCounts.set(a, (artistCounts.get(a) || 0) + 1);
            });
        });

        let mainArtists: { name: string }[] = [];
        const withArtists: { name: string }[] = [];

        if (releaseType === 7) {
            allUniqueArtists.forEach(a => {
                if (a !== 'Various Artists') {
                    mainArtists.push({ name: a });
                }
            });
        } else {
            let mainArtistName = firstTrack.common?.albumartist || 'Various Artists';

            if (mainArtistName === 'Various Artists' || !mainArtistName) {
                let maxCount = 0;
                let mostFrequent = '';
                artistCounts.forEach((count, artist) => {
                    if (count > maxCount) {
                        maxCount = count;
                        mostFrequent = artist;
                    }
                });
                if (mostFrequent) {
                    mainArtistName = mostFrequent;
                }
            }

            const mainArtistComponents = splitArtists(mainArtistName, RED_ARTIST_DELIMITER);
            mainArtists = mainArtistComponents.map(name => ({ name }));

            allUniqueArtists.forEach(a => {
                if (!mainArtistComponents.includes(a) && a !== 'Various Artists') {
                    withArtists.push({ name: a });
                }
            });
        }

        let currentDisc: number | null = null;
        const tracklistLines: string[] = [];

        tracks.forEach(t => {
            if ('error' in t) {
                tracklistLines.push(`${t.filename} (Error)`);
                return;
            }

            const discNo = t.common?.disk?.no || 1;
            const trackNo = t.common?.track?.no
                ? String(t.common.track.no).padStart(2, '0')
                : '00';

            if (isMultiDisc && discNo !== currentDisc) {
                if (currentDisc !== null) tracklistLines.push('');
                tracklistLines.push(`[b]Disc ${discNo}[/b]`);
                currentDisc = discNo;
            }

            const trackLabel = isMultiDisc ? `${discNo}-${trackNo}` : trackNo;
            tracklistLines.push(`${trackLabel}. ${t.common?.title || t.filename}`);
        });

        const tracklist = tracklistLines.join('\n');
        const description = mixed ? `Sourced from TIDAL\n\n${details}` : 'Sourced from TIDAL';
        const maxBitDepth = Math.max(...Array.from(bitDepths));
        const encoding = maxBitDepth >= 24 ? '24bit Lossless' : 'Lossless';

        const response = {
            status: 'success',
            response: {
                source: 'Crossfade',
                group: {
                    wikiBody: tracklist,
                    bbBody: tracklist,
                    name: albumName,
                    year,
                    categoryId: 1,
                    releaseType: releaseType || 1,
                    categoryName: 'Music',
                    musicInfo: {
                        composers: [],
                        dj: [],
                        artists: mainArtists,
                        with: withArtists,
                        conductor: [],
                        remixedBy: [],
                        producer: [],
                    },
                    recordLabel: label,
                    catalogueNumber: upc,
                    tags: [],
                },
                torrent: {
                    media: 'WEB',
                    format: 'FLAC',
                    encoding,
                    remasterYear: year,
                    remasterRecordLabel: label,
                    remasterCatalogueNumber: upc,
                    description,
                },
            },
        };

        return NextResponse.json(response);
    } catch (error) {
        console.error('Error generating RED template:', error);
        return NextResponse.json({ error: 'Failed to generate template' }, { status: 500 });
    }
}
