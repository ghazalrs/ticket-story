// Turns Atlassian Document Format (ADF), the JSON Jira uses for rich text such
// as comment bodies, into plain text.
// See https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/

/** A node in an ADF document. Only the fields we read are typed. */
export interface AdfNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

// Nodes that start on a new line in plain text.
const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'listItem',
  'panel',
  'rule',
  'tableRow',
  'mediaSingle',
]);

/**
 * Returns the plain text of an ADF document: block nodes are separated by
 * line breaks, mentions become "@Name", and list items start with "- ".
 * Returns "" for a missing or empty document.
 */
export function adfToText(doc: AdfNode | null | undefined): string {
  if (!doc) return '';
  const lines: string[] = [];
  let current = '';
  // Text to put before the next inline content, such as "- " for a list item.
  let prefix = '';

  const append = (text: string) => {
    if (current === '') {
      current = prefix;
      prefix = '';
    }
    current += text;
  };

  const flush = () => {
    if (current.trim() !== '') lines.push(current.trim());
    current = '';
  };

  const walk = (node: AdfNode) => {
    switch (node.type) {
      case 'text':
        append(node.text ?? '');
        return;
      case 'mention': {
        const name = String(node.attrs?.text ?? '');
        append(name.startsWith('@') ? name : `@${name}`);
        return;
      }
      case 'emoji':
        append(String(node.attrs?.text ?? node.attrs?.shortName ?? ''));
        return;
      case 'inlineCard':
        append(String(node.attrs?.url ?? ''));
        return;
      case 'hardBreak':
        flush();
        return;
    }

    const isBlock = BLOCK_TYPES.has(node.type);
    if (isBlock) flush();
    if (node.type === 'listItem') prefix = '- ';
    for (const child of node.content ?? []) walk(child);
    if (isBlock) flush();
    // An empty list item must not leave its "- " for the next line.
    if (node.type === 'listItem') prefix = '';
  };

  walk(doc);
  flush();
  return lines.join('\n');
}
