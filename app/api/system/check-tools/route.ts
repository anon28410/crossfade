import { checkTools } from '@/lib/tool-check';
import { NextResponse } from 'next/server';

export async function GET() {
    const result = await checkTools();
    return NextResponse.json(result);
}
