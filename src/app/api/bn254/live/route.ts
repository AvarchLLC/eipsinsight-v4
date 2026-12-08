import { NextResponse } from 'next/server';
import { getBn254LiveData } from '@/lib/bn254-live';

export const dynamic = 'force-dynamic';

export async function GET() {
  const data = await getBn254LiveData();
  return NextResponse.json(data, {
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
