import { describe, expect, it } from 'vitest';
import { adfToText, type AdfNode } from './adf';

const doc = (...content: AdfNode[]): AdfNode => ({ type: 'doc', content });
const paragraph = (...content: AdfNode[]): AdfNode => ({ type: 'paragraph', content });
const text = (value: string): AdfNode => ({ type: 'text', text: value });

describe('adfToText', () => {
  it('puts each paragraph on its own line', () => {
    expect(adfToText(doc(paragraph(text('First')), paragraph(text('Second'))))).toBe('First\nSecond');
  });

  it('joins inline text within a paragraph', () => {
    expect(adfToText(doc(paragraph(text('Retry '), text('3 times'))))).toBe('Retry 3 times');
  });

  it('writes mentions as @Name, with or without a leading @ in the source', () => {
    const withAt: AdfNode = { type: 'mention', attrs: { text: '@Maya' } };
    const withoutAt: AdfNode = { type: 'mention', attrs: { text: 'Tom' } };
    expect(adfToText(doc(paragraph(withAt, text(' and '), withoutAt)))).toBe('@Maya and @Tom');
  });

  it('prefixes list items with "- "', () => {
    const list: AdfNode = {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [paragraph(text('One'))] },
        { type: 'listItem', content: [paragraph(text('Two'))] },
      ],
    };
    expect(adfToText(doc(paragraph(text('Steps:')), list))).toBe('Steps:\n- One\n- Two');
  });

  it('does not carry an empty list item\'s prefix onto the next line', () => {
    const list: AdfNode = { type: 'bulletList', content: [{ type: 'listItem', content: [] }] };
    expect(adfToText(doc(list, paragraph(text('After'))))).toBe('After');
  });

  it('breaks lines at hard breaks', () => {
    expect(adfToText(doc(paragraph(text('Line 1'), { type: 'hardBreak' }, text('Line 2'))))).toBe('Line 1\nLine 2');
  });

  it('returns an empty string for a missing or empty body', () => {
    expect(adfToText(undefined)).toBe('');
    expect(adfToText(null)).toBe('');
    expect(adfToText(doc())).toBe('');
  });
});
