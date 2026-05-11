import { readFile } from 'node:fs/promises';
import Anthropic from '@anthropic-ai/sdk';
import { MODELS } from '@pra/shared';

// Lazy-init so the SDK reads ANTHROPIC_API_KEY at call time, not module-load.
// server.ts loads .env after its imports complete; with eager init, vision.ts
// would capture an empty key when the parent shell exports ANTHROPIC_API_KEY="".
let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export interface VisionAnalysisInput {
  imagePath: string;
  prompt: string;
  model?: string;
  maxTokens?: number;
}

export async function analyzeImage(input: VisionAnalysisInput): Promise<string> {
  const buf = await readFile(input.imagePath);
  const base64 = buf.toString('base64');
  const ext = input.imagePath.toLowerCase().split('.').pop() ?? 'png';
  const mediaType =
    ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' :
    ext === 'webp' ? 'image/webp' :
    ext === 'gif' ? 'image/gif' :
    'image/png';

  const resp = await getClient().messages.create({
    model: input.model ?? MODELS.SPECIALIST,
    max_tokens: input.maxTokens ?? 2048,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: mediaType, data: base64 },
          },
          { type: 'text', text: input.prompt },
        ],
      },
    ],
  });

  const text = resp.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
  return text;
}
