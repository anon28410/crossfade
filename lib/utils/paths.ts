import path from 'path';
import fs from 'fs-extra';

export const WATCH_DIR_NAME = 'watch';
export const SPECTROGRAMS_DIR_NAME = 'spectrograms';

function resolveProjectDir(name: string): string {
    const cwd = process.cwd();
    return cwd.endsWith('src') ? path.join(cwd, '..', name) : path.join(cwd, name);
}

export function getWatchPath(): string {
    return process.env.WATCH_DIR || resolveProjectDir(WATCH_DIR_NAME);
}

export function getSpectrogramsPath(): string {
    return resolveProjectDir(SPECTROGRAMS_DIR_NAME);
}

export async function ensureWatchDir() {
    const watchPath = getWatchPath();
    await fs.ensureDir(watchPath);
    return watchPath;
}

export async function ensureSpectrogramsDir() {
    const specPath = getSpectrogramsPath();
    await fs.ensureDir(specPath);
    return specPath;
}

export function getOutputDir(): string | null {
    const outputDir = process.env.OUTPUT_DIR;
    if (!outputDir) return null;
    return outputDir;
}
