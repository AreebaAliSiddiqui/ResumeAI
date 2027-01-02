/**
 * Reports words for people that are written into the code instead of `messages/en.json`.
 *
 * Three places are checked: text and expressions between tags, attributes and properties that hold
 * text (such as `aria-label` and `label`), and any other string that reads like a sentence.
 */

const TEXT_ATTRIBUTE =
  /^(aria-(label|description|roledescription|valuetext|placeholder)|placeholder|title|alt|label|description|heading|preview|message|summary|text|\w+(Label|Title|Text|Message|Note|Description|Placeholder))$/;
const TEXT_PROPERTY =
  /^(label|title|text|description|summary|heading|question|answer|message|hint|subject|placeholder|prompt|\w+(Label|Title|Text|Message|Note|Description|Placeholder))$/;
const CODE_ATTRIBUTE = /^(className|style|key|id|href|src|d|sizes|rel|pattern|accept)$/;
const CODE_PROPERTY = /^(className|style|queryKey|key|id|href)$/;

const hasWord = (text) => /\p{L}{2}/u.test(text);

/** Two or more words that start with a capital letter or end like a sentence. */
const isSentence = (text) => {
  const words = text.trim().split(/\s+/);
  if (words.length < 2 || !hasWord(text)) return false;
  if (/^(SELECT|INSERT|UPDATE|DELETE|WITH) /.test(text.trim())) return false;
  if (words.some((word) => /var\(--|^\[|\]:|[<{]/.test(word))) return false;
  const plain = words.filter((word) => /^[\p{L}\p{N}’'",.:;!?()&…“”—-]+$/u.test(word));
  if (plain.length < words.length / 2) return false;
  return (
    /^["“]?\p{Lu}\p{L}*[,:]?\s\S*\p{L}/u.test(text.trim()) || /\p{L}[.!?…]$/u.test(text.trim())
  );
};

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Require UI text to come from the message catalogue' },
    schema: [
      {
        type: 'object',
        properties: { names: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    messages: {
      hardcoded:
        'Move "{{text}}" to messages/en.json and read it with useTranslations, getTranslations or translate.',
    },
  },
  create(context) {
    /** Names that are the same in every language, such as products. */
    const names = new Set(context.options[0]?.names ?? []);
    const report = (node, text) => {
      const shown = text.trim().replace(/\s+/g, ' ');
      if (!names.has(shown)) {
        context.report({ node, messageId: 'hardcoded', data: { text: shown.slice(0, 60) } });
      }
    };

    const nameOf = (key) =>
      key.type === 'JSXIdentifier' || key.type === 'Identifier'
        ? key.name
        : String(key.value ?? '');

    /** Where the value of an expression ends up: the nearest parent that is not a mere choice. */
    const destination = (node) => {
      let child = node;
      let parent = node.parent;
      while (
        (parent.type === 'ConditionalExpression' && parent.test !== child) ||
        (parent.type === 'LogicalExpression' && parent.right === child) ||
        parent.type === 'TSAsExpression' ||
        parent.type === 'TSSatisfiesExpression'
      ) {
        child = parent;
        parent = parent.parent;
      }
      return { parent, child };
    };

    const check = (node, text) => {
      if (!hasWord(text)) return;
      const { parent, child } = destination(node);
      if (parent.type === 'JSXExpressionContainer') {
        if (parent.parent.type !== 'JSXAttribute') return report(node, text);
        const name = nameOf(parent.parent.name);
        if (TEXT_ATTRIBUTE.test(name)) return report(node, text);
        if (CODE_ATTRIBUTE.test(name)) return;
      }
      if (parent.type === 'JSXAttribute') {
        const name = nameOf(parent.name);
        if (TEXT_ATTRIBUTE.test(name)) return report(node, text);
        if (CODE_ATTRIBUTE.test(name)) return;
      }
      if (parent.type === 'Property') {
        if (parent.key === child) return;
        const name = nameOf(parent.key);
        if (CODE_PROPERTY.test(name)) return;
        // One small word is more often a value, such as `message: 'ok'`, than a text.
        if (TEXT_PROPERTY.test(name) && /\p{Lu}|\s/u.test(text)) return report(node, text);
      }
      if (parent.type === 'ImportDeclaration' || parent.type === 'ExpressionStatement') return;
      if (parent.type === 'TSLiteralType') return;
      if (parent.type === 'CallExpression') {
        const callee = context.sourceCode.getText(parent.callee);
        if (/^console\.|(^|\.)(cn|cva|querySelector(All)?|query)$/.test(callee)) return;
      }
      if (isSentence(text)) report(node, text);
    };

    return {
      JSXText(node) {
        // Entities such as &middot; are not words.
        if (hasWord(node.value)) report(node, node.value);
      },
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateLiteral(node) {
        if (node.parent.type === 'TaggedTemplateExpression') return;
        const text = node.quasis.map((part) => part.value.cooked ?? '').join(' … ');
        const words = text.replaceAll('…', ' ');
        if (node.expressions.length === 0) check(node, text);
        else if (/(^|\s)\p{L}{2,}(\s|[.,:;!?)]|$)/u.test(words)) check(node, text);
      },
    };
  },
};
