import { NextResponse } from 'next/server'

/**
 * Health Check Endpoint
 * Used by Docker HEALTHCHECK, HAProxy, and monitoring tools
 *
 * @returns JSON response with health status
 */
export async function GET() {
  const health = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: process.env.NEXT_PUBLIC_COMMIT_ID || 'unknown',
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
  }

  return NextResponse.json(health, { status: 200 })
}

// Disable static generation for this route
export const dynamic = 'force-dynamic'
