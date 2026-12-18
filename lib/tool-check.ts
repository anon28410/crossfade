import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

const execFileAsync = promisify(execFile);

export type ToolStatus = {
    name: string;
    exists: boolean;
    path?: string;
};

export type ToolCheckResult = {
    allExists: boolean;
    tools: ToolStatus[];
    mkbrrPresetExists?: boolean;
};

const REQUIRED_TOOLS = ['sox', 'mkbrr', 'salmon'];

async function checkMkbrrPreset(): Promise<boolean> {
    const tempDir = os.tmpdir();
    const dummyFile = path.join(tempDir, `mkbrr_check_${Date.now()}`);
    const outputFile = `${dummyFile}.torrent`;
    const presetName = 'red';

    try {
        await fs.writeFile(dummyFile, 'test');

        try {
            await execFileAsync('mkbrr', ['create', dummyFile, '-P', presetName, '-o', outputFile]);
            return true;
        } catch (error: unknown) {
            // Only treat the preset as missing when mkbrr explicitly reports it.
            const stderr = (error as { stderr?: string })?.stderr;
            if (stderr && stderr.includes(`preset "${presetName}" not found`)) {
                return false;
            }
            return true;
        }
    } catch (error) {
        console.error('Error checking mkbrr preset:', error);
        return false;
    } finally {
        try {
            await fs.unlink(dummyFile);
            await fs.unlink(outputFile).catch(() => { });
        } catch {
        }
    }
}

export async function checkTools(): Promise<ToolCheckResult> {
    const results: ToolStatus[] = await Promise.all(
        REQUIRED_TOOLS.map(async (tool) => {
            try {
                const { stdout } = await execFileAsync('which', [tool]);
                return {
                    name: tool,
                    exists: true,
                    path: stdout.trim(),
                };
            } catch {
                return {
                    name: tool,
                    exists: false,
                };
            }
        })
    );

    const allExists = results.every((result) => result.exists);

    let mkbrrPresetExists = true;
    const mkbrrStatus = results.find(r => r.name === 'mkbrr');
    if (mkbrrStatus && mkbrrStatus.exists) {
        mkbrrPresetExists = await checkMkbrrPreset();
    }

    return {
        allExists: allExists && mkbrrPresetExists,
        tools: results,
        mkbrrPresetExists,
    };
}
