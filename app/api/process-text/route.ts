import { NextResponse, after } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getLLMProvider, getModelForProvider } from '@/lib/ai-clients';
import { recordTokenUsage } from '@/lib/rate-limiting';
import {
  cleanMessageText,
  parseMessageText,
  truncateForLLM,
  TEXT_IMPORT_MAX_BYTES,
  TEXT_IMPORT_MAX_LLM_CHARS,
  TEXT_IMPORT_MIN_CHARS,
} from '@/lib/text-import/parse-messages';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const VALID_CATEGORIES = [
  'Science', 'Technology', 'Artificial Intelligence', 'Business',
  'Health', 'Education', 'Politics', 'Environment', 'Arts', 'Sports',
  'Personal Development', 'Other',
];

const ALLOWED_EXTENSIONS = /\.(txt|md|markdown)$/i;

interface ParsedAiContent {
  title?: string;
  summary_text: string;
  summary_json: {
    key_points: string[];
    main_ideas: string[];
    insights: string[];
  };
  category: string;
}

function normalizeStringArray(val: unknown): string[] {
  return Array.isArray(val) ? val.map(String).filter((s) => s.trim().length > 0) : [];
}

export async function POST(request: Request) {
  let inputTokens = 0;
  let outputTokens = 0;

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

    let rawText = '';
    let userTitle = '';
    let userCategory = '';
    let sourceRef = 'Pasted note';
    let fileName: string | undefined;

    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      let formData: FormData;
      try {
        formData = await request.formData();
      } catch {
        return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
      }

      const file = formData.get('file');
      userTitle = formData.get('title')?.toString().trim() || '';
      userCategory = formData.get('category')?.toString().trim() || '';

      if (!file || !(file instanceof File)) {
        return NextResponse.json({ error: 'No valid text file uploaded' }, { status: 400 });
      }

      if (file.size > TEXT_IMPORT_MAX_BYTES) {
        return NextResponse.json(
          { error: `File is too large. Maximum size is ${Math.round(TEXT_IMPORT_MAX_BYTES / (1024 * 1024))} MB.` },
          { status: 400 }
        );
      }

      const mime = (file.type || '').toLowerCase().split(';')[0].trim();
      const hasAllowedExt = ALLOWED_EXTENSIONS.test(file.name);
      const hasExplicitTextMime = mime === 'text/plain' || mime === 'text/markdown';
      if (!hasAllowedExt && !hasExplicitTextMime) {
        return NextResponse.json({ error: 'Only .txt and .md text files are supported.' }, { status: 400 });
      }

      fileName = file.name || 'notes.txt';
      sourceRef = fileName;
      rawText = await file.text();
    } else {
      let body: { text?: unknown; title?: unknown; category?: unknown; sourceRef?: unknown };
      try {
        body = await request.json();
      } catch {
        return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
      }

      if (typeof body.text !== 'string') {
        return NextResponse.json({ error: 'Text content is required' }, { status: 400 });
      }
      if (new TextEncoder().encode(body.text).length > TEXT_IMPORT_MAX_BYTES) {
        return NextResponse.json(
          { error: `Text is too large. Maximum size is ${Math.round(TEXT_IMPORT_MAX_BYTES / (1024 * 1024))} MB.` },
          { status: 400 }
        );
      }

      rawText = body.text;
      userTitle = typeof body.title === 'string' ? body.title.trim() : '';
      userCategory = typeof body.category === 'string' ? body.category.trim() : '';
      if (typeof body.sourceRef === 'string' && body.sourceRef.trim()) {
        sourceRef = body.sourceRef.trim().slice(0, 200);
        if (ALLOWED_EXTENSIONS.test(sourceRef)) {
          fileName = sourceRef;
        }
      }
    }

    const parsed = parseMessageText(rawText, fileName);
    const cleanedText = parsed.cleanedText || cleanMessageText(rawText);

    if (!cleanedText || cleanedText.length < TEXT_IMPORT_MIN_CHARS) {
      return NextResponse.json(
        { error: `Please provide at least ${TEXT_IMPORT_MIN_CHARS} characters of text.` },
        { status: 400 }
      );
    }

    const { text: truncatedText, truncated: wasTruncated, truncatedFrom } = truncateForLLM(
      cleanedText,
      parsed.isWhatsAppFormat,
      TEXT_IMPORT_MAX_LLM_CHARS
    );

    const modelName = getModelForProvider('claude-3-haiku');
    let aiContent: ParsedAiContent;

    try {
      const llmProvider = getLLMProvider();
      const aiResponse = await llmProvider.createCompletion({
        model: modelName,
        system: `You are an AI assistant that summarizes and organizes notes, text extracts, and exported chat messages.
Ignore chat metadata noise (timestamps, "<Media omitted>", repeated greetings) and focus on the actual ideas, links, decisions, and takeaways.
Categorize the note into one of these categories:
${VALID_CATEGORIES.join(', ')}

IMPORTANT: Respond with ONLY a valid JSON object. No markdown, no code blocks, no extra text.
Do NOT include the original text in your response.

{
  "title": "A clear, concise title (max 80 chars)",
  "summary_text": "A concise summary of the note (max 250 words)",
  "summary_json": {
    "key_points": ["point 1", "point 2", "point 3"],
    "main_ideas": ["idea 1", "idea 2"],
    "insights": ["insight 1", "insight 2"]
  },
  "category": "One of the predefined categories"
}`,
        messages: [
          {
            role: 'user',
            content: `Process this ${parsed.isWhatsAppFormat ? 'exported chat message extract' : 'text note'}${sourceRef ? ` (source: ${sourceRef})` : ''}:\n\n${truncatedText}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 1000,
      });

      inputTokens = aiResponse.usage?.input_tokens || 0;
      outputTokens = aiResponse.usage?.output_tokens || 0;

      const rawOutput = aiResponse.content || '';
      const jsonBlockMatch = rawOutput.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
      const jsonObjectMatch = rawOutput.match(/\{[\s\S]*\}/);
      const jsonString = jsonBlockMatch?.[1] || jsonObjectMatch?.[0] || rawOutput;

      const parsedJson = JSON.parse(jsonString) as Record<string, unknown>;
      const rawSummaryJson =
        typeof parsedJson.summary_json === 'string'
          ? JSON.parse(parsedJson.summary_json)
          : (parsedJson.summary_json as Record<string, unknown> | undefined);

      const categoryCandidate = typeof parsedJson.category === 'string' ? parsedJson.category.trim() : '';
      const resolvedCategory = VALID_CATEGORIES.includes(categoryCandidate)
        ? categoryCandidate
        : (userCategory || 'Other');

      aiContent = {
        title: typeof parsedJson.title === 'string' ? parsedJson.title.trim().slice(0, 120) : undefined,
        summary_text:
          typeof parsedJson.summary_text === 'string' && parsedJson.summary_text.trim()
            ? parsedJson.summary_text.trim()
            : truncatedText.slice(0, 400),
        summary_json: {
          key_points: normalizeStringArray(rawSummaryJson?.key_points),
          main_ideas: normalizeStringArray(rawSummaryJson?.main_ideas),
          insights: normalizeStringArray(rawSummaryJson?.insights),
        },
        category: resolvedCategory,
      };
    } catch (aiError) {
      console.error('[process-text] AI processing failed, using fallback summary:', aiError);
      aiContent = {
        summary_text: truncatedText.slice(0, 400) + (truncatedText.length > 400 ? '...' : ''),
        summary_json: {
          key_points: [],
          main_ideas: [],
          insights: [],
        },
        category: userCategory || 'Other',
      };
    }

    const finalTitle = userTitle || aiContent.title || parsed.suggestedTitle || 'Untitled Note';
    const finalCategory = userCategory && VALID_CATEGORIES.includes(userCategory)
      ? userCategory
      : aiContent.category;

    const { data, error: insertError } = await supabaseAdmin
      .from('knowledgebase')
      .insert({
        user_id: user.id,
        source_type: 'note',
        source_ref: sourceRef,
        raw_text: truncatedText,
        summary_text: aiContent.summary_text,
        summary_json: aiContent.summary_json,
        category: finalCategory,
        title: finalTitle,
      })
      .select()
      .single();

    if (insertError) {
      console.error('[process-text] Supabase insert error:', insertError);
      return NextResponse.json(
        { error: `Database error: ${insertError.message || 'Failed to save note'}` },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json({ error: 'No data returned from database' }, { status: 500 });
    }

    if (inputTokens > 0 || outputTokens > 0) {
      await recordTokenUsage(user.id, '/api/process-text', modelName, inputTokens, outputTokens);
    }

    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:3000';
      const payload = {
        entryId: data.id,
        userId: user.id,
        sourceType: 'note',
        category: finalCategory,
        title: finalTitle,
        summary: aiContent.summary_text,
      };
      after(async () => {
        try {
          const res = await fetch(`${baseUrl}/api/automations/trigger`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cronSecret}`,
            },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            console.error(`[process-text] automation trigger returned ${res.status}`);
          }
        } catch (e) {
          console.error('[process-text] automation trigger failed:', e instanceof Error ? e.message : e);
        }
      });
    }

    return NextResponse.json({
      success: true,
      data,
      truncated: wasTruncated,
      truncatedFrom,
      urlsFound: parsed.urls.length,
    });
  } catch (err) {
    const error = err as Error;
    console.error('[process-text] Unhandled error:', error);
    return NextResponse.json(
      { error: `Internal server error: ${error.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
