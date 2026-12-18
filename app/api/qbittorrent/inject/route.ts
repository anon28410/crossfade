import { NextResponse } from 'next/server';
import fs from 'fs-extra';
import path from 'path';
import { addTorrent, recheckTorrent } from '@/lib/qbittorrent';
import { findTorrentFile } from '@/lib/utils/file-ops';
import { QbittorrentInjectResponse } from '@/types';

export async function POST(request: Request) {
    try {
        const { albumPath } = await request.json();

        if (!albumPath || !(await fs.pathExists(albumPath))) {
            return NextResponse.json({ error: 'Invalid album path' }, { status: 400 });
        }

        const torrentPath = await findTorrentFile(albumPath);
        if (!torrentPath) {
            return NextResponse.json({ error: 'Torrent file not found. Please create it first.' }, { status: 404 });
        }

        const torrentData = await fs.readFile(torrentPath);
        const filename = path.basename(torrentPath);

        const hash = await addTorrent(torrentData, filename, 'RED');
        await recheckTorrent(hash);

        const response: QbittorrentInjectResponse = { success: true, hash };
        return NextResponse.json(response);
    } catch (error) {
        console.error('Error injecting torrent:', error);
        const errorMessage = error instanceof Error ? error.message : String(error);
        return NextResponse.json({
            error: 'Failed to inject torrent',
            details: errorMessage,
        }, { status: 500 });
    }
}
