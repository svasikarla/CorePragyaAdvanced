import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { normalizeUrlForDedup } from '@/lib/text-import/parse-messages';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const MAX_URLS_PER_CHECK = 500;

/**
 * POST /api/check-urls
 * Body: { urls: string[] }
 * Returns { existing: string[] } — the subset of input URLs already present
 * in the authenticated user's knowledgebase (url, email, or rss entries).
 */
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Missing or invalid authorization header' }, { status: 401 });
    }

    const token = authHeader.split(' ')[1];
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let urls: string[];
    try {
      const body = await request.json();
      if (!Array.isArray(body?.urls)) {
        return NextResponse.json({ error: 'urls array is required' }, { status: 400 });
      }
      urls = body.urls
        .filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
        .slice(0, MAX_URLS_PER_CHECK);
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    if (urls.length === 0) {
      return NextResponse.json({ existing: [] });
    }

    // Load user's saved link references (and metadata.original_url for redirected links
    // such as share.google -> article URL). Fall back cleanly if metadata column is absent.
    let rows: Array<{ source_ref?: string | null; metadata?: Record<string, unknown> | null }> = [];
    const primary = await supabaseAdmin
      .from('knowledgebase')
      .select('source_ref, metadata')
      .eq('user_id', user.id)
      .in('source_type', ['url', 'email', 'rss'])
      .order('created_at', { ascending: false })
      .limit(5000);

    if (primary.error) {
      const msg = primary.error.message || '';
      if (msg.includes('metadata') || primary.error.code === '42703' || primary.error.code === 'PGRST204') {
        const fallback = await supabaseAdmin
          .from('knowledgebase')
          .select('source_ref')
          .eq('user_id', user.id)
          .in('source_type', ['url', 'email', 'rss'])
          .order('created_at', { ascending: false })
          .limit(5000);
        if (fallback.error) {
          console.error('[check-urls] Supabase query error:', fallback.error);
          return NextResponse.json({ error: 'Failed to check existing URLs' }, { status: 500 });
        }
        rows = fallback.data || [];
      } else {
        console.error('[check-urls] Supabase query error:', primary.error);
        return NextResponse.json({ error: 'Failed to check existing URLs' }, { status: 500 });
      }
    } else {
      rows = primary.data || [];
    }

    const savedSet = new Set<string>();
    for (const row of rows) {
      if (typeof row.source_ref === 'string' && row.source_ref.trim()) {
        savedSet.add(normalizeUrlForDedup(row.source_ref));
      }
      const origUrl = row.metadata?.original_url;
      if (typeof origUrl === 'string' && origUrl.trim()) {
        savedSet.add(normalizeUrlForDedup(origUrl));
      }
    }

    const existing = urls.filter((u) => savedSet.has(normalizeUrlForDedup(u)));
    return NextResponse.json({ existing });
  } catch (err) {
    const error = err as Error;
    console.error('[check-urls] Unhandled error:', error);
    return NextResponse.json(
      { error: `Internal server error: ${error.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
