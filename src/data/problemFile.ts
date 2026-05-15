/**
 * Render a contest problem (or set of problems) as a single Markdown
 * document that can be dropped into the sandbox file tree as PROBLEM.md.
 *
 * Goals:
 *   - The contestant can click PROBLEM.md and read the spec inside the IDE.
 *   - The agent's read_file tool can pull the same text via list_files /
 *     read_file, so prompts like "解决这道题" don't need extra context to
 *     succeed — the agent simply opens PROBLEM.md.
 *   - Public test cases (isHidden === false) are included; hidden ones are
 *     intentionally elided to keep the on-disk doc consistent with what the
 *     contestant could otherwise see in the side panel.
 */
import type { Problem } from '../types';

function trim(s: string | undefined | null): string {
  return (s ?? '').toString().trim();
}

function fmtExamples(p: Problem): string {
  const blocks: string[] = [];
  for (const [i, ex] of (p.examples ?? []).entries()) {
    const parts: string[] = [`### Example ${i + 1}`];
    if (ex.input != null) {
      parts.push('**Input**');
      parts.push('```');
      parts.push(ex.input);
      parts.push('```');
    }
    if (ex.output != null) {
      parts.push('**Output**');
      parts.push('```');
      parts.push(ex.output);
      parts.push('```');
    }
    if (ex.explanation) {
      parts.push('**Explanation**');
      parts.push(ex.explanation);
    }
    blocks.push(parts.join('\n'));
  }
  // Public (non-hidden) test cases are also useful for the agent.
  const visibleCases = (p.testCases ?? []).filter((c) => !c.isHidden);
  for (const [i, tc] of visibleCases.entries()) {
    blocks.push(
      [
        `### Public test case ${i + 1}`,
        '**Input**',
        '```',
        tc.input,
        '```',
        '**Expected output**',
        '```',
        tc.expectedOutput,
        '```',
      ].join('\n'),
    );
  }
  return blocks.join('\n\n');
}

function renderOne(p: Problem, index: number, total: number): string {
  const head = total > 1 ? `## Problem ${index + 1}: ${p.title}` : `## ${p.title}`;
  const sections: string[] = [head];

  const desc = trim(p.description);
  if (desc) sections.push(desc);

  const ifmt = trim(p.inputFormat);
  if (ifmt) sections.push(`### Input\n${ifmt}`);

  const ofmt = trim(p.outputFormat);
  if (ofmt) sections.push(`### Output\n${ofmt}`);

  const constraints = (p.constraints ?? []).map(trim).filter(Boolean);
  if (constraints.length > 0) {
    sections.push(['### Constraints', ...constraints.map((c) => `- ${c}`)].join('\n'));
  }

  const ex = fmtExamples(p);
  if (ex) sections.push(ex);

  const meta = [
    `Time limit: ${p.timeLimit} ms`,
    `Memory limit: ${p.memoryLimit} MB`,
    `Score: ${p.points}`,
  ].join(' · ');
  sections.push(`---\n_${meta}_`);

  if ((p.hints ?? []).length > 0) {
    sections.push(['### Hints', ...(p.hints ?? []).map((h) => `- ${h}`)].join('\n'));
  }
  return sections.join('\n\n');
}

/**
 * Build the markdown body of `PROBLEM.md` for a contest's problem list.
 * Returns an empty string when no problems are present, so the caller can
 * decide whether to inject the file at all.
 */
export function buildProblemMarkdown(
  contestTitle: string,
  problems: Problem[] | null | undefined,
): string {
  const ps = problems ?? [];
  if (ps.length === 0) return '';
  const head = `# ${contestTitle}`.trim();
  const body = ps.map((p, i) => renderOne(p, i, ps.length)).join('\n\n');
  return `${head}\n\n${body}\n`;
}
