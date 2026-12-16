import { NextResponse } from 'next/server';
import { getPgPool } from '@/lib/db/pg';

export async function GET() {
  let dbConnected = false;
  try {
    const pool = getPgPool();
    await pool.query('SELECT 1');
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  return NextResponse.json({
    ok: true,
    dbConnected,
    timestamp: Date.now(),
    serverTime: new Date().toISOString(),
  });
}

