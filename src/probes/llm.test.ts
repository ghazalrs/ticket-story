import { describe, expect, it } from 'vitest';
import type { ModelDetails } from '@forge/llm';
import { pickCheapestHaiku } from './pick-model';

const model = (name: string, cls: ModelDetails['class'], status: ModelDetails['status'], input: number, output: number): ModelDetails => ({
  model: name,
  class: cls,
  status,
  pricing: { inputCreditsPerMillionTokens: input, outputCreditsPerMillionTokens: output },
});

describe('pickCheapestHaiku', () => {
  it('picks the cheapest active Haiku model', () => {
    const picked = pickCheapestHaiku([
      model('claude-sonnet-5-5', 'sonnet', 'active', 20, 20),
      model('claude-haiku-old', 'haiku', 'deprecated', 1, 1),
      model('claude-haiku-4-5', 'haiku', 'active', 8, 8),
      model('claude-haiku-5-5', 'haiku', 'active', 5, 5),
    ]);
    expect(picked?.model).toBe('claude-haiku-5-5');
  });

  it('returns undefined when no active Haiku model is listed', () => {
    expect(pickCheapestHaiku([model('claude-opus-5-5', 'opus', 'active', 50, 50)])).toBeUndefined();
  });
});
