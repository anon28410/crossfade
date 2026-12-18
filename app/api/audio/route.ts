import { NextResponse } from 'next/server';
import fs from 'fs-extra';
import mime from 'mime';

function createFileStream(file: fs.ReadStream, signal: AbortSignal): ReadableStream {
    return new ReadableStream({
        start(controller) {
            if (signal.aborted) {
                file.destroy();
                return;
            }
            const onAbort = () => file.destroy();
            signal.addEventListener('abort', onAbort);
            file.on('data', (chunk) => {
                try {
                    controller.enqueue(chunk);
                } catch {
                    file.destroy();
                }
            });
            file.on('end', () => {
                signal.removeEventListener('abort', onAbort);
                try {
                    controller.close();
                } catch {
                }
            });
            file.on('error', (err) => {
                signal.removeEventListener('abort', onAbort);
                try {
                    controller.error(err);
                } catch {
                }
            });
        },
        cancel() {
            file.destroy();
        },
    });
}

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const filePath = searchParams.get('path');

    if (!filePath) {
        return NextResponse.json({ error: 'Path is required' }, { status: 400 });
    }

    try {
        if (!(await fs.pathExists(filePath))) {
            return NextResponse.json({ error: 'File not found' }, { status: 404 });
        }

        const stat = await fs.stat(filePath);
        if (!stat.isFile()) {
            return NextResponse.json({ error: 'Not a file' }, { status: 400 });
        }

        const fileSize = stat.size;
        const range = request.headers.get('range');
        const contentType = mime.getType(filePath) || 'application/octet-stream';

        if (range) {
            const parts = range.replace(/bytes=/, '').split('-');
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
            const chunksize = (end - start) + 1;
            const stream = createFileStream(fs.createReadStream(filePath, { start, end }), request.signal);

            return new NextResponse(stream, {
                status: 206,
                headers: {
                    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                    'Accept-Ranges': 'bytes',
                    'Content-Length': chunksize.toString(),
                    'Content-Type': contentType,
                },
            });
        }

        const stream = createFileStream(fs.createReadStream(filePath), request.signal);
        return new NextResponse(stream, {
            headers: {
                'Content-Length': fileSize.toString(),
                'Content-Type': contentType,
            },
        });
    } catch (error) {
        console.error('Error serving audio file:', error);
        return NextResponse.json({ error: 'Failed to serve file' }, { status: 500 });
    }
}
