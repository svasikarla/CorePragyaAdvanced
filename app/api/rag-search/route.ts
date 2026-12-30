import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { generateEmbeddings, getLLMProvider, getModelForProvider } from '@/lib/ai-clients';

// Create a Supabase client with admin privileges
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// Embedding model to use
const EMBEDDING_MODEL = 'text-embedding-3-small';

export async function POST(request: Request) {
  try {
    // Get the authorization header
    const authHeader = request.headers.get('Authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Missing or invalid authorization header' }, { status: 401 });
    }

    // Extract the token
    const token = authHeader.split(' ')[1];

    // Verify the token and get the user
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      console.error('Auth error:', authError);
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // User-scoped client. match_embeddings filters rows by `kb.user_id = auth.uid()`,
    // so the RPC MUST run with the user's JWT — the service-role client makes
    // auth.uid() NULL and the function returns zero matches for everything.
    const supabaseUser = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { global: { headers: { Authorization: `Bearer ${token}` } } }
    );

    // Get request body parameters
    const { query, limit = 5, useAI = true } = await request.json();

    if (!query || typeof query !== 'string' || query.trim() === '') {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 });
    }

    // Generate embedding for the query using Cohere
    const embeddingResults = await generateEmbeddings(query.trim());
    const queryEmbedding = embeddingResults[0];

    // Search for similar chunks using vector similarity
    let { data: similarChunks, error: searchError } = await supabaseUser.rpc(
      'match_embeddings',
      {
        query_embedding: queryEmbedding,
        match_threshold: 0.5,
        match_count: limit
      }
    );

    if (searchError) {
      console.error('Error searching embeddings:', searchError);

      if (searchError.message && searchError.message.includes('function "match_embeddings" does not exist')) {
        return NextResponse.json(
          { error: 'Search function "match_embeddings" is missing. Please run database migrations.' },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: 'Failed to search embeddings' }, { status: 500 });
    }

    if (!similarChunks || similarChunks.length === 0) {
      return NextResponse.json({ results: [], message: 'No similar content found' });
    }

    const kbIds = [...new Set((similarChunks as any[]).map((chunk: any) => chunk.kb_id))];

    const { data: knowledgeEntries, error: kbError } = await supabaseAdmin
      .from('knowledgebase')
      .select('id, title, category, summary_text, source_ref, source_type')
      .in('id', kbIds)
      .eq('user_id', user.id);

    if (kbError) {
      console.error('Error fetching knowledge entries:', kbError);
      return NextResponse.json({ error: 'Failed to fetch knowledge entries' }, { status: 500 });
    }

    const results = (similarChunks as any[]).map((chunk: any) => {
      const knowledgeEntry = (knowledgeEntries ?? []).find((entry: any) => entry.id === chunk.kb_id);
      return {
        chunk_id: chunk.id,
        kb_id: chunk.kb_id,
        chunk_text: chunk.chunk_text,
        chunk_index: chunk.chunk_index,
        similarity: chunk.similarity,
        title: knowledgeEntry?.title || 'Unknown',
        category: knowledgeEntry?.category || 'Uncategorized',
        summary: knowledgeEntry?.summary_text || '',
        source_url: knowledgeEntry?.source_ref || '',
        source_type: knowledgeEntry?.source_type || 'unknown'
      };
    });

    // If AI enhancement is requested, generate an AI response
    let aiResponse = null;
    if (useAI && results.length > 0) {
      // Combine the chunks for context
      const context = results
        .map((r: any) => r.chunk_text)
        .join('\n\n')
        .substring(0, 15000); // Limit context size

      // Generate AI response using LLM provider
      const llmProvider = getLLMProvider();
      const modelName = getModelForProvider('claude-3-5-sonnet');

      const completion = await llmProvider.createCompletion({
        model: modelName,
        system: 'You are an AI assistant for CorePragya, a knowledge management system. Answer the user\'s question based on the provided context. If the context doesn\'t contain relevant information or you cannot find specific information in the context to answer the question, respond with: "I don\'t have enough information about [topic] in your knowledge base."',
        messages: [
          {
            role: 'user',
            content: `Context information is below.
---------------------
${context}
---------------------
Given the context information and not prior knowledge, answer the question: ${query}

IMPORTANT: Only use information from the context above. If the context doesn't contain enough information to fully answer the question, state clearly: "I don't have enough information about [specific topic] in your knowledge base." Do not use any external knowledge.`
          }
        ],
        temperature: 0.5,
        max_tokens: 500
      });

      aiResponse = completion.content;
    }

    return NextResponse.json({
      results,
      aiResponse,
      message: `Found ${results.length} relevant chunks`
    });

  } catch (err) {
    const error = err as Error;
    console.error('Unhandled error in RAG search:', error);
    return NextResponse.json({
      error: `Internal server error: ${error.message || 'Unknown error'}`
    }, { status: 500 });
  }
}
