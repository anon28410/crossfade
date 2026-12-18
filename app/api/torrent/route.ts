import { NextResponse } from 'next/server';
import { execFile } from 'child_process';
import util from 'util';
import fs from 'fs-extra';
import path from 'path';
import { findTorrentFile } from '@/lib/utils/file-ops';
import { TorrentCreationResponse } from '@/types';

const execFileAsync = util.promisify(execFile);

interface ExecError extends Error {
    stdout?: string;
    stderr?: string;
}

export async function POST(request: Request) {
    try {
        const { albumPath } = await request.json();

        if (!albumPath || !(await fs.pathExists(albumPath))) {
            return NextResponse.json({ error: 'Invalid album path' }, { status: 400 });
        }

        const parentDir = path.dirname(albumPath);
        const albumDirName = path.basename(albumPath);

        const { stdout, stderr } = await execFileAsync(
            'mkbrr',
            ['create', albumDirName, '-P', 'red'],
            { cwd: parentDir }
        );

        const torrentPath = await findTorrentFile(albumPath);

        if (torrentPath && (await fs.pathExists(torrentPath))) {
            const torrentData = await fs.readFile(torrentPath);
            const response: TorrentCreationResponse = {
                success: true,
                output: stdout,
                filename: path.basename(torrentPath),
                data: torrentData.toString('base64'),
            };
            return NextResponse.json(response);
        }

        const response: TorrentCreationResponse = {
            success: false,
            output: stdout,
            errorOutput: stderr || 'Torrent file not found after generation.',
            error: 'Torrent file not found',
        };
        return NextResponse.json(response);
    } catch (error) {
        console.error('Error creating torrent:', error);
        const execError = error as ExecError;
        return NextResponse.json({
            error: 'Failed to create torrent',
            details: execError.message,
            output: execError.stdout,
            errorOutput: execError.stderr,
        }, { status: 500 });
    }
}
