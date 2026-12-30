import { NextResponse, after } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getLLMProvider, getModelForProvider } from '@/lib/ai-clients';
import {
  extractTextFromHtml,
  extractTitleFromHtml,
  fetchYouTubeOEmbed,
  isYouTubeUrl,
} from '@/lib/url-extract';

// Create a Supabase client
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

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

    // Get the URL from the request body
    let url: string;
    try {
      const body = await request.json();
      url = body.url;
    } catch (parseError) {
      console.error('Error parsing request body:', parseError);
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    if (!url) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }

    // Validate URL format
    try {
      new URL(url);
    } catch (urlError) {
      console.error('Invalid URL format:', urlError);
      return NextResponse.json({ error: 'Invalid URL format' }, { status: 400 });
    }

    // Fetch content from the URL (or official YouTube oEmbed for YouTube links)
    let title = 'Untitled Page';
    let textContent = '';
    let resolvedUrl = url;
    let isYouTube = false;
    let metadata: Record<string, unknown> = {};

    if (isYouTubeUrl(url)) {
      try {
        const yt = await fetchYouTubeOEmbed(url);
        if (yt) {
          isYouTube = true;
          title = yt.title;
          resolvedUrl = yt.canonicalUrl;
          textContent = [
            `YouTube Video: ${yt.title}`,
            `Channel: ${yt.authorName}`,
            yt.authorUrl ? `Channel URL: ${yt.authorUrl}` : '',
            `Video URL: ${yt.canonicalUrl}`,
            'Note: Only public YouTube video metadata (title and channel) is available without fetching a transcript.',
          ]
            .filter(Boolean)
            .join('\n');
          metadata = {
            source_kind: 'youtube_oembed',
            author_name: yt.authorName,
            ...(yt.thumbnailUrl ? { thumbnail_url: yt.thumbnailUrl } : {}),
            ...(resolvedUrl !== url ? { original_url: url } : {}),
          };
        }
      } catch (ytErr) {
        console.warn('[process-url] YouTube oEmbed failed, falling back to fetch:', ytErr);
      }
    }

    if (!isYouTube) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);

        const response = await fetch(url, {
          signal: controller.signal,
          redirect: 'follow',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
          }
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          return NextResponse.json({
            error: `Failed to fetch URL content: ${response.status} ${response.statusText}`
          }, { status: 400 });
        }

        if (response.url && /^https?:\/\//i.test(response.url) && !response.url.includes('google.com/sorry')) {
          resolvedUrl = response.url;
        }

        const htmlContent = await response.text();

        if (!htmlContent || htmlContent.trim().length === 0) {
          return NextResponse.json({ error: 'Empty content from URL' }, { status: 400 });
        }

        title = extractTitleFromHtml(htmlContent, resolvedUrl);
        textContent = extractTextFromHtml(htmlContent);
        if (resolvedUrl !== url) {
          metadata = { original_url: url };
        }
      } catch (error) {
        const fetchError = error as Error;
        console.error('Error fetching URL:', fetchError);
        return NextResponse.json({
          error: `Failed to fetch URL: ${fetchError.message || 'Unknown error'}`
        }, { status: 400 });
      }
    }

    // Process the content with LLM provider
    let aiContent;
    try {
      // Limit the text content to avoid token limit issues
      const truncatedText = textContent.substring(0, 15000);

      const llmProvider = getLLMProvider();
      const modelName = getModelForProvider('claude-3-haiku');
      const providerName = llmProvider.getProviderName();

      const aiResponse = await llmProvider.createCompletion({
        model: modelName,
        system: `You are an AI assistant that categorizes and summarizes content from web pages.
        Analyze the text, ignoring navigation, ads, footers, etc.
        Provide a concise summary and categorize it into one of these categories:
        Science, Technology, Artificial Intelligence, Business, Health, Education, Politics, Environment, Arts, Sports, Other

        IMPORTANT: Respond with ONLY a valid JSON object. No markdown, no code blocks, no extra text.
        Do NOT include the original text in your response.

        {
          "summary_text": "A concise summary of the content (max 250 words)",
          "summary_json": {
            "key_points": ["point 1", "point 2", "point 3"],
            "main_ideas": ["idea 1", "idea 2"],
            "insights": ["insight 1", "insight 2"]
          },
          "category": "One of the predefined categories"
        }`,
        messages: [
          {
            role: "user",
            content: `Process this text content from ${resolvedUrl}:

            Text content: ${truncatedText}`
          }
        ],
        temperature: 0.3,
        max_tokens: 2500,
      });

      if (!aiResponse.content) {
        console.error('Invalid AI response:', { providerName, modelName, aiResponse });
        return NextResponse.json(
          { error: `AI returned empty content (${providerName}/${modelName})` },
          { status: 500 }
        );
      }

      // Parse the AI response
      try {
        let contentToParse = aiResponse.content;

        // Try to extract JSON from markdown code blocks if present
        const jsonBlockMatch = contentToParse.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
        if (jsonBlockMatch) {
          contentToParse = jsonBlockMatch[1];
        } else {
          // Try to find JSON object in the response
          const jsonMatch = contentToParse.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            contentToParse = jsonMatch[0];
          }
        }

        aiContent = JSON.parse(contentToParse);

        // Set raw_text from the extracted content (not from LLM output)
        aiContent.raw_text = truncatedText;

        // Validate the AI response structure
        if (!aiContent.summary_text || !aiContent.summary_json || !aiContent.category) {
          console.error('Invalid AI content structure:', { providerName, modelName, aiContent });
          return NextResponse.json(
            { error: `AI returned invalid content structure (${providerName}/${modelName})` },
            { status: 500 }
          );
        }

        // Validate the category
        const validCategories = [
          'Science', 'Technology', 'Artificial Intelligence', 'Business',
          'Health', 'Education', 'Politics', 'Environment', 'Arts', 'Sports', 'Other'
        ];

        if (!validCategories.includes(aiContent.category)) {
          console.warn('Invalid category, defaulting to "Other":', aiContent.category);
          aiContent.category = 'Other';
        }
      } catch (parseError) {
        console.error('Error parsing AI response:', { providerName, modelName, parseError });
        console.error('AI response content:', aiResponse.content);
        return NextResponse.json(
          { error: `Failed to parse AI response (${providerName}/${modelName})` },
          { status: 500 }
        );
      }
    } catch (error) {
      const aiError = error as Error;
      console.error('LLM API error:', aiError);
      return NextResponse.json({
        error: `AI processing error: ${aiError.message || 'Unknown error'}`
      }, { status: 500 });
    }

    // Verify the knowledgebase table exists (schema is managed by migrations, never runtime DDL)
    try {
      const { error: tableError } = await supabaseAdmin
        .from('knowledgebase')
        .select('id')
        .limit(1);

      if (tableError && tableError.code === '42P01') {
        console.error('Knowledgebase table does not exist:', tableError);
        return NextResponse.json(
          { error: 'Database table "knowledgebase" is missing. Please run database migrations.' },
          { status: 500 }
        );
      }
    } catch (tableCheckError) {
      console.error('Error checking table existence:', tableCheckError);
    }

    // Insert the data into Supabase
    try {
      // Ensure summary_json is an object, not a string
      let summaryJsonData = aiContent.summary_json;
      if (typeof summaryJsonData === 'string') {
        try {
          summaryJsonData = JSON.parse(summaryJsonData);
        } catch (e) {
          console.error('Error parsing summary_json string:', e);
          summaryJsonData = {
            key_points: [],
            main_ideas: [],
            insights: []
          };
        }
      }

      const baseRow = {
        user_id: user.id,
        source_type: 'url',
        source_ref: resolvedUrl,
        raw_text: aiContent.raw_text,
        summary_text: aiContent.summary_text,
        summary_json: summaryJsonData,
        category: aiContent.category,
        title: title,
      };

      const hasMetadata = Object.keys(metadata).length > 0;
      let { data, error } = await supabaseAdmin
        .from('knowledgebase')
        .insert(hasMetadata ? { ...baseRow, metadata } : baseRow)
        .select()
        .single();

      // Retry without metadata if the column has not been migrated yet
      if (
        error &&
        hasMetadata &&
        ((error.message || '').includes('metadata') || error.code === '42703' || error.code === 'PGRST204')
      ) {
        const retry = await supabaseAdmin
          .from('knowledgebase')
          .insert(baseRow)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        console.error('Supabase insert error:', error);
        return NextResponse.json({
          error: `Database error: ${error.message || 'Failed to save to database'}`
        }, { status: 500 });
      }

      if (!data) {
        console.error('No data returned from insert');
        return NextResponse.json({ error: 'No data returned from database' }, { status: 500 });
      }

      // Fire automation trigger after responding (skip if CRON_SECRET is unset)
      const cronSecret = process.env.CRON_SECRET;
      if (cronSecret) {
        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";
        const payload = {
          entryId: data.id,
          userId: user.id,
          sourceType: "url",
          category: aiContent.category,
          title: title,
          summary: aiContent.summary_text ?? "",
        };
        after(async () => {
          try {
            const res = await fetch(`${baseUrl}/api/automations/trigger`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${cronSecret}`,
              },
              body: JSON.stringify(payload),
            });
            if (!res.ok) {
              console.error(`[process-url] automation trigger returned ${res.status}`);
            }
          } catch (e) {
            console.error("[process-url] automation trigger failed:", e instanceof Error ? e.message : e);
          }
        });
      } else {
        console.warn("[process-url] CRON_SECRET is not set; skipping automation trigger");
      }

      return NextResponse.json({ success: true, data });
    } catch (error) {
      const dbError = error as Error;
      console.error('Database operation error:', dbError);
      return NextResponse.json({
        error: `Database operation failed: ${dbError.message || 'Unknown error'}`
      }, { status: 500 });
    }

  } catch (err) {
    const error = err as Error;
    console.error('Unhandled error processing URL:', error);
    return NextResponse.json({
      error: `Internal server error: ${error.message || 'Unknown error'}`
    }, { status: 500 });
  }
}
