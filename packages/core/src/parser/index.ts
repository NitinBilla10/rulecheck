import fs from 'node:fs';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import YAML from 'yaml';
import type { Content, ListItem, Paragraph, Root } from 'mdast';
import type { InstructionFile, RawInstruction } from '../types/index.js';

interface FrontmatterExtraction {
  frontmatter?: Record<string, unknown>;
  body: string;
  bodyStartLineOffset: number;
  warnings: string[];
}

export function extractFrontmatter(content: string): FrontmatterExtraction {
  const lines = content.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    return {
      body: content,
      bodyStartLineOffset: 0,
      warnings: [],
    };
  }

  let closingIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i]?.trim() === '---') {
      closingIndex = i;
      break;
    }
  }

  if (closingIndex === -1) {
    return {
      body: content,
      bodyStartLineOffset: 0,
      warnings: ['Unclosed YAML frontmatter block (missing closing "---").'],
    };
  }

  const yamlText = lines.slice(1, closingIndex).join('\n');
  const body = lines.slice(closingIndex + 1).join('\n');
  const bodyStartLineOffset = closingIndex + 1;

  try {
    const parsed: unknown = YAML.parse(yamlText);
    if (parsed !== null && parsed !== undefined && typeof parsed !== 'object') {
      return {
        body,
        bodyStartLineOffset,
        warnings: ['YAML frontmatter must be a key-value mapping.'],
      };
    }
    return {
      ...(parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? { frontmatter: parsed as Record<string, unknown> }
        : {}),
      body,
      bodyStartLineOffset,
      warnings: [],
    };
  } catch (error) {
    return {
      body,
      bodyStartLineOffset,
      warnings: [
        `Malformed YAML frontmatter: ${error instanceof Error ? error.message : String(error)}`,
      ],
    };
  }
}

function getNodeSourceText(bodyLines: string[], startLine: number, endLine: number): string {
  return bodyLines.slice(startLine - 1, endLine).join('\n');
}

function extractInlineText(node: Content | Root): string {
  if ('value' in node && typeof node.value === 'string') {
    if (node.type === 'inlineCode') {
      return `\`${node.value}\``;
    }
    return node.value;
  }
  if ('children' in node && Array.isArray(node.children)) {
    return node.children.map((child) => extractInlineText(child)).join('');
  }
  return '';
}

function splitSentencesPreservingCode(text: string): string[] {
  const sentences: string[] = [];
  let current = '';
  let inBackticks = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch === '`') {
      inBackticks = !inBackticks;
      current += ch;
      continue;
    }

    current += ch;

    if (!inBackticks && (ch === '.' || ch === '!' || ch === '?')) {
      const next = text[i + 1];
      const prev = text[i - 1] ?? '';
      // Split only when period is followed by whitespace/end and not part of an extension/abbreviation
      const looksLikeExtensionOrAbbrev =
        ch === '.' && (next === '/' || (next !== undefined && /[a-zA-Z0-9_-]/.test(next)));
      const endsWithEllipsis = text.slice(Math.max(0, i - 2), i + 1) === '...';

      if (
        !looksLikeExtensionOrAbbrev &&
        !endsWithEllipsis &&
        prev !== '.' &&
        (next === undefined || /\s/.test(next))
      ) {
        const trimmed = current.trim();
        if (trimmed) {
          sentences.push(trimmed);
        }
        current = '';
      }
    }
  }

  const remainder = current.trim();
  if (remainder) {
    sentences.push(remainder);
  }
  return sentences;
}

const DIRECTIVE_INDICATOR_REGEX =
  /\b(must|should|shall|always|never|do not|don't|avoid|prohibit|forbid|require|required|ensure|use|prefer|write|keep|follow|make|optimize|handle|place|put|name|enforce|disallow|ban|restrict|all|every|no\s+[a-z`])/i;

function isLikelyInstruction(text: string, fromList: boolean): boolean {
  const cleaned = text.trim();
  if (cleaned.length < 4) {
    return false;
  }
  if (/^https?:\/\/\S+$/i.test(cleaned)) {
    return false;
  }
  if (fromList) {
    // List items in instruction files are normally instructions unless purely a section lead-in ending with ':'
    if (cleaned.endsWith(':') && cleaned.split(/\s+/).length <= 6) {
      return false;
    }
    return true;
  }
  return DIRECTIVE_INDICATOR_REGEX.test(cleaned);
}

function findSentenceLineRange(
  bodyLines: string[],
  blockStartLine: number,
  blockEndLine: number,
  sentence: string,
): { startLine: number; endLine: number } {
  const probe = sentence.replace(/`/g, '').slice(0, Math.min(28, sentence.length)).trim();
  if (!probe) {
    return { startLine: blockStartLine, endLine: blockEndLine };
  }

  for (let lineNum = blockStartLine; lineNum <= blockEndLine; lineNum += 1) {
    const lineText = (bodyLines[lineNum - 1] ?? '').replace(/`/g, '');
    if (lineText.includes(probe)) {
      return { startLine: lineNum, endLine: lineNum };
    }
  }

  return { startLine: blockStartLine, endLine: blockEndLine };
}

function extractFromParagraph(
  paragraph: Paragraph,
  bodyLines: string[],
  file: InstructionFile,
  headingContext: string[],
  offset: number,
  fromList: boolean,
): RawInstruction[] {
  const startLine = paragraph.position?.start.line ?? 1;
  const endLine = paragraph.position?.end.line ?? startLine;
  const text = extractInlineText(paragraph).replace(/\s+/g, ' ').trim();

  if (!text) {
    return [];
  }

  // If a paragraph in a list has a trailing colon introducing a sub-list, skip the lead-in
  if (fromList && text.endsWith(':') && text.split(/\s+/).length <= 8) {
    return [];
  }

  const sentences = splitSentencesPreservingCode(text);
  const results: RawInstruction[] = [];

  for (const sentence of sentences) {
    if (!isLikelyInstruction(sentence, fromList)) {
      continue;
    }
    const range =
      sentences.length === 1
        ? { startLine, endLine }
        : findSentenceLineRange(bodyLines, startLine, endLine, sentence);

    results.push({
      originalText: sentence,
      location: {
        file: file.relativePath,
        startLine: range.startLine + offset,
        endLine: range.endLine + offset,
      },
      format: file.format,
      headingContext: [...headingContext],
      ...(file.frontmatter ? { frontmatter: file.frontmatter } : {}),
    });
  }

  return results;
}

function extractFromListItem(
  item: ListItem,
  bodyLines: string[],
  file: InstructionFile,
  headingContext: string[],
  offset: number,
): RawInstruction[] {
  const results: RawInstruction[] = [];
  for (const child of item.children) {
    if (child.type === 'paragraph') {
      results.push(...extractFromParagraph(child, bodyLines, file, headingContext, offset, true));
    } else if (child.type === 'list') {
      for (const nestedItem of child.children) {
        results.push(...extractFromListItem(nestedItem, bodyLines, file, headingContext, offset));
      }
    }
  }

  // Fallback if list item had unexpected inline content without paragraph wrapper
  if (results.length === 0 && item.position) {
    const raw = getNodeSourceText(bodyLines, item.position.start.line, item.position.end.line)
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
      .trim();
    if (isLikelyInstruction(raw, true)) {
      results.push({
        originalText: raw,
        location: {
          file: file.relativePath,
          startLine: item.position.start.line + offset,
          endLine: item.position.end.line + offset,
        },
        format: file.format,
        headingContext: [...headingContext],
        ...(file.frontmatter ? { frontmatter: file.frontmatter } : {}),
      });
    }
  }

  return results;
}

export function parseInstructionFileContent(
  file: InstructionFile,
  content: string,
): { file: InstructionFile; instructions: RawInstruction[] } {
  const warnings: string[] = [...file.parseWarnings];

  // Check for unclosed fenced code blocks before remark parses
  const fenceMatches = content.match(/^```/gm);
  if (fenceMatches && fenceMatches.length % 2 !== 0) {
    warnings.push('Unclosed fenced code block detected; Markdown parsing may be partial.');
  }

  let body = content;
  let offset = 0;
  let frontmatter = file.frontmatter;

  if (file.format === 'cursor-mdc' || content.startsWith('---')) {
    const fm = extractFrontmatter(content);
    body = fm.body;
    offset = fm.bodyStartLineOffset;
    if (fm.frontmatter) {
      frontmatter = fm.frontmatter;
    }
    warnings.push(...fm.warnings);
  }

  const updatedFile: InstructionFile = {
    ...file,
    ...(frontmatter ? { frontmatter } : {}),
    parseWarnings: warnings,
  };

  const bodyLines = body.split(/\r?\n/);
  const ast = unified().use(remarkParse).parse(body);
  const headingStack: Array<{ depth: number; text: string }> = [];
  const instructions: RawInstruction[] = [];

  for (const node of ast.children) {
    if (node.type === 'heading') {
      const heading = node;
      const text = extractInlineText(heading).trim();
      while (
        headingStack.length > 0 &&
        headingStack[headingStack.length - 1]!.depth >= heading.depth
      ) {
        headingStack.pop();
      }
      if (text) {
        headingStack.push({ depth: heading.depth, text });
      }
      continue;
    }

    const headingContext = headingStack.map((h) => h.text);

    if (node.type === 'list') {
      for (const item of node.children) {
        instructions.push(
          ...extractFromListItem(item, bodyLines, updatedFile, headingContext, offset),
        );
      }
    } else if (node.type === 'paragraph') {
      instructions.push(
        ...extractFromParagraph(node, bodyLines, updatedFile, headingContext, offset, false),
      );
    }
  }

  return { file: updatedFile, instructions };
}

export function parseInstructionFiles(files: InstructionFile[]): {
  files: InstructionFile[];
  instructions: RawInstruction[];
} {
  const updatedFiles: InstructionFile[] = [];
  const allInstructions: RawInstruction[] = [];

  for (const file of files) {
    try {
      const content = fs.readFileSync(file.path, 'utf8');
      const parsed = parseInstructionFileContent(file, content);
      updatedFiles.push(parsed.file);
      allInstructions.push(...parsed.instructions);
    } catch (error) {
      updatedFiles.push({
        ...file,
        parseWarnings: [
          ...file.parseWarnings,
          `Failed to parse file: ${error instanceof Error ? error.message : String(error)}`,
        ],
      });
    }
  }

  return { files: updatedFiles, instructions: allInstructions };
}
