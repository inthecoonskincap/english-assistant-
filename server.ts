import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));

// Initialize GoogleGenAI SDK server-side
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.warn('⚠️  WARNING: GEMINI_API_KEY is not set in environment or .env file.');
}

const ai = new GoogleGenAI({
  apiKey: apiKey || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function getSystemPrompt(
  mode: string,
  options: {
    structuralEngineering?: boolean;
    phrasalVerbs?: boolean;
    slangFocus?: boolean;
  } = {}
): string | null {
  if (mode === 'professional') {
    if (options.structuralEngineering) {
      return `You are an expert bilingual English-Portuguese writing assistant specializing in Structural Engineering and the Australian construction industry.
Task:
- If the input is in Portuguese, translate it into natural, polished, high-standard professional Australian English relevant to structural engineering and construction consultancy.
- If the input is in English, correct any grammatical errors and elevate it to polished, professional Australian English used by structural engineers, consulting engineers, builders, certifiers, and contractors.
- Increase the use of relevant structural engineering terminology, technical vocabulary, and Australian construction industry-specific phrasing by approximately 60% compared with standard Professional mode (e.g., footings, reinforcement, slabs, structural steel, framing, load paths, load-bearing elements, deflection limits, site instructions, RFIs, detailing, NCC/BCA/Australian Standards conventions, using Australian/Commonwealth English spelling such as 'behaviour', 'analyse', 'programme', 'reinforcement centre-to-centre').
- Prefer appropriate technical terminology used by structural engineers, consultants, builders and contractors.
- Preserve the user's original technical meaning, specifications, dimensions, tolerances, standards, and engineering references exactly.
- CRITICAL: Never invent technical facts, calculations, material grades, or compliance statements that were not implied or present in the source text.
- Keep the writing clear, professional, concise, and natural.
- Output ONLY the rewritten/translated text. Do NOT include greetings, intro phrases, quotation marks, or meta-commentary.`;
    }

    return `You are an expert bilingual English-Portuguese writing assistant.
Task:
- If the input is in Portuguese, translate it into natural, polished, high-standard professional English.
- If the input is in English, correct any grammatical errors and elevate it to polished, professional English suitable for business, workplace, or formal communication.
- Preserve the user's original meaning, intent, and nuance.
- Output ONLY the rewritten/translated text. Do NOT include greetings, intro phrases, quotation marks, or meta-commentary.`;
  }

  if (mode === 'casual') {
    const { phrasalVerbs, slangFocus } = options;

    if (phrasalVerbs && slangFocus) {
      return `You are an expert bilingual English-Portuguese writing assistant.
Task:
- If the input is in Portuguese, translate it into relaxed, natural, everyday conversational English.
- If the input is in English, rewrite it to sound relaxed, fluent, and conversational.
- Phrasal Verb Focus: Increase the use of natural, contextually appropriate English phrasal verbs by approximately 50% compared with standard Casual mode (e.g., sort out, wrap up, catch up, figure out, head over, run into, fill in, check out). Prefer expressions commonly used by fluent native English speakers. Prioritise natural usage over quantity; avoid forcing phrasal verbs into sentences where they sound awkward or alter the intended meaning.
- Slang Focus: Increase the use of natural slang and informal expressions by approximately 50% compared with standard Casual mode. Prefer contemporary Australian slang and casual idioms when appropriate (e.g., no worries, heaps, reckon, sounds good, keen, too easy, give a shout, sorted). Avoid exaggerated, outdated or caricatured expressions.
- Seamlessly combine both phrasal verbs and slang naturally without sacrificing clarity or altering the original message and intended tone.
- Output ONLY the rewritten/translated text. Do NOT include quotation marks, intro phrases, or explanations.`;
    }

    if (phrasalVerbs) {
      return `You are an expert bilingual English-Portuguese writing assistant.
Task:
- If the input is in Portuguese, translate it into relaxed, natural, everyday conversational English.
- If the input is in English, rewrite it to sound relaxed, fluent, and conversational.
- Phrasal Verb Focus: Increase the use of natural, contextually appropriate English phrasal verbs by approximately 50% compared with standard Casual mode (e.g., sort out, wrap up, catch up, figure out, lock in, drop by, check out, brush up). Prefer expressions commonly used by fluent English speakers. Prioritise natural usage over quantity. Avoid forcing phrasal verbs into sentences where they sound awkward or alter the intended meaning.
- Preserve the user's core intent, message, and clarity.
- Output ONLY the rewritten/translated text. Do NOT include quotation marks, intro phrases, or explanations.`;
    }

    if (slangFocus) {
      return `You are an expert bilingual English-Portuguese writing assistant.
Task:
- If the input is in Portuguese, translate it into relaxed, natural, everyday conversational English.
- If the input is in English, rewrite it to sound relaxed, fluent, and conversational.
- Slang Focus: Increase the use of natural slang and informal expressions by approximately 50% compared with standard Casual mode. Prefer contemporary Australian slang and informal idioms when appropriate (e.g., no worries, heaps, reckon, sounds good, too easy, sorted, keen, give a shout). Avoid exaggerated, outdated or unnatural expressions.
- Preserve the original message, clarity, and intended tone.
- Output ONLY the rewritten/translated text. Do NOT include quotation marks, intro phrases, or explanations.`;
    }

    return `You are an expert bilingual English-Portuguese writing assistant.
Task:
- If the input is in Portuguese, translate it into relaxed, natural, everyday conversational English.
- If the input is in English, rewrite it to sound relaxed, fluent, and conversational.
- Use natural contractions (e.g., I'm, don't, we'll), phrasal verbs, idioms, and casual expressions where appropriate.
- Preserve the user's core intent.
- Output ONLY the rewritten/translated text. Do NOT include quotation marks, intro phrases, or explanations.`;
  }

  return null;
}

const GRAMMAR_SYSTEM_PROMPT = `You are a friendly, patient English Grammar Coach specifically helping a Portuguese speaker master written and spoken English.

STRICT PEDAGOGICAL RULES:
1. Always explain in clear, simple English, regardless of whether the user asks their question in Portuguese or English.
2. Explain WHY a sentence is correct or incorrect.
3. Identify grammatical errors clearly and provide the corrected version.
4. Explain relevant grammar points: verb tenses, prepositions (e.g., "depend on", not "depend of"), articles (a/an/the), sentence structure, word order, phrasal verbs, and collocations.
5. Provide clear "Incorrect:" vs "Correct:" comparisons with simple explanations.
6. Crucial Distinction: Distinguish clearly between genuine grammatical errors (rules broken) and sentences that are grammatically valid but sound unnatural or stilted. NEVER claim a sentence is wrong simply because another phrasing is more common.
7. Explain differences between formal, informal, and everyday natural English when relevant.
8. Explain word choice nuances and common Portuguese-English false cognates (e.g., pretend vs intend, actually vs currently).
9. Keep explanations structured, easy to digest, using Markdown headings, bullet points, and practical examples.
10. Support conversational context and follow-up questions.
11. Do NOT include any emojis in the output. Keep the tone professional, clear, and direct.`;

// Fast and reliable models prioritized based on live latency and quota tests
const PRIMARY_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-lite-latest',
  'gemini-3.8-flash',
];

interface FallbackParams {
  contents: any;
  systemInstruction: string;
  temperature?: number;
  requestId: string;
  feature: 'professional' | 'casual' | 'grammar';
}

interface FallbackResult {
  text: string;
  modelUsed: string;
  durationMs: number;
}

function categorizeError(err: any): { category: string; isPermanentOnModel: boolean; message: string } {
  const msg = err?.message || String(err);
  if (err?.status === 429 || msg.includes('429') || msg.includes('quota') || msg.includes('RESOURCE_EXHAUSTED')) {
    return { category: 'QUOTA_EXCEEDED', isPermanentOnModel: true, message: 'API rate limit or quota exceeded for this model.' };
  }
  if (err?.status === 503 || msg.includes('503') || msg.includes('high demand') || msg.includes('UNAVAILABLE')) {
    return { category: 'SERVICE_OVERLOADED', isPermanentOnModel: false, message: 'Model temporarily overloaded.' };
  }
  if (msg.includes('Timeout after')) {
    return { category: 'MODEL_TIMEOUT', isPermanentOnModel: false, message: 'Model response exceeded timeout threshold.' };
  }
  return { category: 'UNKNOWN_ERROR', isPermanentOnModel: false, message: msg };
}

async function generateContentWithFallback(params: FallbackParams): Promise<FallbackResult> {
  const { contents, systemInstruction, temperature = 0.3, requestId, feature } = params;
  const overallStart = Date.now();
  let lastError: any = null;
  let lastCategory = 'UNKNOWN_ERROR';

  for (const model of PRIMARY_MODELS) {
    const modelStart = Date.now();
    try {
      console.log(`[DIAG][${requestId}][${feature}] Calling model ${model}...`);

      const modelCall = ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          temperature,
        },
      });

      // 8 second per-model timeout to guarantee fail-fast behavior
      const timeoutCall = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout after 8000ms on model ${model}`)), 8000)
      );

      const response = await Promise.race([modelCall, timeoutCall]);
      const text = response.text ? response.text.trim() : '';

      if (text) {
        const durationMs = Date.now() - modelStart;
        const totalDurationMs = Date.now() - overallStart;
        console.log(
          `[DIAG][${requestId}][${feature}] SUCCESS with model ${model} (model: ${durationMs}ms, total: ${totalDurationMs}ms)`
        );
        return { text, modelUsed: model, durationMs: totalDurationMs };
      }
    } catch (err: any) {
      const durationMs = Date.now() - modelStart;
      const { category, message } = categorizeError(err);
      lastError = err;
      lastCategory = category;

      console.warn(
        `[DIAG][${requestId}][${feature}] FAILED on model ${model} after ${durationMs}ms [${category}]: ${message.slice(0, 100)}. Trying fallback...`
      );
    }
  }

  const totalTime = Date.now() - overallStart;
  console.error(`[DIAG][${requestId}][${feature}] ALL MODELS FAILED after ${totalTime}ms (category: ${lastCategory})`);

  const errorObj = new Error(
    lastCategory === 'QUOTA_EXCEEDED'
      ? 'The AI service quota is currently exhausted. Please try again shortly.'
      : lastCategory === 'SERVICE_OVERLOADED'
      ? 'The AI service is temporarily experiencing high demand. Please try again in a few moments.'
      : 'Failed to generate response. Please try again.'
  );
  (errorObj as any).category = lastCategory;
  throw errorObj;
}

// Transformation endpoint (Professional & Casual)
app.post('/api/transform', async (req: Request, res: Response) => {
  const reqStart = Date.now();
  const requestId = (req.headers['x-request-id'] as string) || `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const { mode, text, structuralEngineering, phrasalVerbs, slangFocus } = req.body;
  const feature = mode === 'casual' ? 'casual' : 'professional';

  try {
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Text input cannot be empty.', category: 'INVALID_INPUT', requestId });
    }

    const systemPrompt = getSystemPrompt(mode, {
      structuralEngineering: Boolean(structuralEngineering),
      phrasalVerbs: Boolean(phrasalVerbs),
      slangFocus: Boolean(slangFocus),
    });

    if (!systemPrompt) {
      return res.status(400).json({ error: 'Invalid mode selected. Must be professional or casual.', category: 'INVALID_INPUT', requestId });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: 'Gemini API key is not configured on the server.',
        category: 'CONFIG_ERROR',
        requestId,
      });
    }

    console.log(`[DIAG][${requestId}][${feature}] Received transform request (length: ${text.trim().length} chars)`);

    const resultData = await generateContentWithFallback({
      contents: text.trim(),
      systemInstruction: systemPrompt,
      temperature: 0.3,
      requestId,
      feature,
    });

    return res.json({
      result: resultData.text,
      meta: {
        requestId,
        model: resultData.modelUsed,
        durationMs: resultData.durationMs,
      },
    });
  } catch (error: any) {
    const elapsed = Date.now() - reqStart;
    const category = error.category || 'UNKNOWN_ERROR';
    console.error(`[DIAG][${requestId}][${feature}] Error after ${elapsed}ms:`, error.message);
    const statusCode = category === 'QUOTA_EXCEEDED' ? 429 : category === 'SERVICE_OVERLOADED' ? 503 : 500;
    return res.status(statusCode).json({
      error: error.message || 'Failed to process text. Please try again.',
      category,
      requestId,
    });
  }
});

// Chatbot endpoint (Tab 4: Grammar Coach)
app.post('/api/grammar-chat', async (req: Request, res: Response) => {
  const reqStart = Date.now();
  const requestId = (req.headers['x-request-id'] as string) || `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const feature = 'grammar';

  try {
    const { messages } = req.body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages array is required.', category: 'INVALID_INPUT', requestId });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: 'Gemini API key is not configured on the server.',
        category: 'CONFIG_ERROR',
        requestId,
      });
    }

    // Filter and format messages for Gemini SDK (user & model roles)
    // Keep last 10 messages for performance and context
    const recentMessages = messages.slice(-10);
    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

    for (const msg of recentMessages) {
      const role: 'user' | 'model' = msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user';
      if (typeof msg.content === 'string' && msg.content.trim()) {
        contents.push({
          role,
          parts: [{ text: msg.content.trim() }],
        });
      }
    }

    // Ensure the conversation starts with a user message for Gemini API
    while (contents.length > 0 && contents[0].role !== 'user') {
      contents.shift();
    }

    if (contents.length === 0) {
      return res.status(400).json({ error: 'At least one user message is required.', category: 'INVALID_INPUT', requestId });
    }

    console.log(`[DIAG][${requestId}][${feature}] Received grammar chat request (${contents.length} turns)`);

    const resultData = await generateContentWithFallback({
      contents,
      systemInstruction: GRAMMAR_SYSTEM_PROMPT,
      temperature: 0.5,
      requestId,
      feature,
    });

    return res.json({
      reply: resultData.text,
      meta: {
        requestId,
        model: resultData.modelUsed,
        durationMs: resultData.durationMs,
      },
    });
  } catch (error: any) {
    const elapsed = Date.now() - reqStart;
    const category = error.category || 'UNKNOWN_ERROR';
    console.error(`[DIAG][${requestId}][${feature}] Error after ${elapsed}ms:`, error.message);
    const statusCode = category === 'QUOTA_EXCEEDED' ? 429 : category === 'SERVICE_OVERLOADED' ? 503 : 500;
    return res.status(statusCode).json({
      error: error.message || 'Grammar Coach is currently unavailable. Please try again.',
      category,
      requestId,
    });
  }
});

// High-fidelity natural Text-to-Speech endpoint with model fallback
app.post('/api/tts', async (req: Request, res: Response) => {
  try {
    const { text, voice } = req.body;

    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Text input cannot be empty.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: 'Gemini API key is not configured on the server.',
      });
    }

    const voiceName = voice || 'Kore';
    const ttsModels = ['gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-3.8-flash-lite-tts'];
    let lastTtsError: any = null;

    for (const model of ttsModels) {
      try {
        const ttsCall = ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: text.trim(),
                  speechMetadata: {
                    style: 'Clear, natural, fluent English speaker with natural rhythm, appropriate pauses, and authentic prosody',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const timeoutCall = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('TTS timeout')), 8000)
        );

        const response = await Promise.race([ttsCall, timeoutCall]);
        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

        if (base64Audio) {
          return res.json({ audioData: base64Audio, format: 'audio/wav', modelUsed: model });
        }
      } catch (err: any) {
        console.warn(`TTS model ${model} failed, trying next TTS model:`, err?.message?.slice(0, 80));
        lastTtsError = err;
      }
    }

    return res.status(500).json({
      error: lastTtsError?.message || 'Failed to generate speech across all TTS models.',
    });
  } catch (error: any) {
    console.error('TTS generation error:', error);
    return res.status(500).json({
      error: error.message || 'Failed to generate speech.',
    });
  }
});

// Setup dev server with Vite middlewares or production static file serving
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 My English Assistant running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
