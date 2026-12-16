import type { AuditReport, SourceLocation } from '../types/index.js';

export interface TerminalFormatOptions {
  color?: boolean;
}

function formatLoc(loc: SourceLocation): string {
  return loc.startLine === loc.endLine
    ? `${loc.file}:${loc.startLine}`
    : `${loc.file}:${loc.startLine}-${loc.endLine}`;
}

function colorize(enabled: boolean, code: string, text: string): string {
  if (!enabled) {
    return text;
  }
  return `\x1b[${code}m${text}\x1b[0m`;
}

export function shouldUseColor(explicit?: boolean): boolean {
  if (explicit !== undefined) {
    return explicit;
  }
  if (process.env['NO_COLOR'] !== undefined || process.env['FORCE_COLOR'] === '0') {
    return false;
  }
  return Boolean(process.stdout.isTTY);
}

export function formatTerminalReport(
  report: AuditReport,
  options: TerminalFormatOptions = {},
): string {
  const useColor = shouldUseColor(options.color);
  const bold = (s: string) => colorize(useColor, '1', s);
  const dim = (s: string) => colorize(useColor, '2', s);
  const green = (s: string) => colorize(useColor, '32', s);
  const yellow = (s: string) => colorize(useColor, '33', s);
  const red = (s: string) => colorize(useColor, '31', s);
  const cyan = (s: string) => colorize(useColor, '36', s);

  const lines: string[] = [];
  lines.push(bold('RuleCheck — AI Instruction Audit'));
  lines.push('');

  const { summary } = report;
  lines.push(
    `${green('✓')} Found ${summary.filesDiscovered} instruction ${summary.filesDiscovered === 1 ? 'file' : 'files'}`,
  );

  if (report.discoveredFiles.length > 0) {
    for (const file of report.discoveredFiles) {
      lines.push(`  ${dim('-')} ${file.relativePath} ${dim(`(${file.format})`)}`);
      for (const warn of file.parseWarnings) {
        lines.push(`    ${yellow('[WARNING]')} ${warn}`);
      }
    }
  }

  lines.push(
    `${green('✓')} Parsed ${summary.instructionsAnalyzed} ${summary.instructionsAnalyzed === 1 ? 'instruction' : 'instructions'}`,
  );
  lines.push(`${green('✓')} Completed instruction classification`);
  lines.push('');

  lines.push(bold('Audit summary'));
  lines.push('');
  lines.push(`Instructions analyzed: ${summary.instructionsAnalyzed}`);
  lines.push('');
  lines.push(`Enforceable: ${summary.classifications.enforceable}`);
  lines.push(`AI-assisted: ${summary.classifications['ai-assisted']}`);
  lines.push(`Ambiguous: ${summary.classifications.ambiguous}`);
  lines.push(`Unsupported: ${summary.classifications.unsupported}`);

  const hasInstructionFindings =
    report.conflicts.length > 0 ||
    report.vagueInstructions.length > 0 ||
    report.duplicates.length > 0;

  if (hasInstructionFindings || report.ruleResults.length > 0) {
    lines.push('');
    lines.push(bold('Findings:'));
  }

  if (summary.filesDiscovered === 0) {
    lines.push('');
    lines.push(
      `${yellow('[WARNING]')} No AI instruction files found (checked AGENTS.md, CLAUDE.md, .cursor/rules/*.mdc, .github/copilot-instructions.md).`,
    );
  }

  for (const conflict of report.conflicts) {
    const label =
      conflict.status === 'confirmed'
        ? red('[CONFLICT]')
        : yellow('[WARNING] Potential conflicting instructions');
    lines.push('');
    lines.push(`${label} ${dim(`(confidence: ${Math.round(conflict.confidence * 100)}%)`)}`);
    lines.push('');
    lines.push(cyan(formatLoc(conflict.instructionA.location)));
    lines.push(`"${conflict.instructionA.text}"`);
    lines.push('');
    lines.push(cyan(formatLoc(conflict.instructionB.location)));
    lines.push(`"${conflict.instructionB.text}"`);
    lines.push(dim(`Reason: ${conflict.reason}`));
  }

  for (const vague of report.vagueInstructions) {
    lines.push('');
    lines.push(`${yellow('[WARNING] Vague instruction')}`);
    lines.push('');
    lines.push(cyan(formatLoc(vague.location)));
    lines.push(`"${vague.instruction}"`);
    lines.push(dim(`Why: ${vague.reason}`));
    lines.push('');
    lines.push('Suggested improvement:');
    lines.push(`"${vague.suggestion}"`);
  }

  for (const dup of report.duplicates) {
    lines.push('');
    lines.push(
      `${yellow(`[WARNING] ${dup.kind === 'exact' ? 'Duplicate instruction' : 'Near-duplicate instruction'}`)}`,
    );
    lines.push('');
    for (const item of dup.instructions) {
      lines.push(`${cyan(formatLoc(item.location))} — "${item.text}"`);
    }
    lines.push(dim(`Reason: ${dup.reason}`));
  }

  if (report.ruleResults.length > 0) {
    lines.push('');
    lines.push(bold('Rule checks:'));
    for (const rule of report.ruleResults) {
      const badge =
        rule.status === 'pass'
          ? green('[PASS]')
          : rule.status === 'fail'
            ? red('[FAIL]')
            : rule.status === 'warning'
              ? yellow('[WARNING]')
              : dim('[UNKNOWN]');
      lines.push('');
      lines.push(`${badge} ${rule.ruleName} (${rule.ruleId})`);
      lines.push(`  ${rule.message}`);
      if (rule.triggeredBy.length > 0) {
        lines.push(
          `  ${dim(`Triggered by: ${rule.triggeredBy.map((loc) => formatLoc(loc)).join(', ')}`)}`,
        );
      }
      for (const ev of rule.evidence.slice(0, 10)) {
        const evLoc = ev.line ? `${ev.file}:${ev.line}` : ev.file;
        lines.push(`  ${dim('-')} ${cyan(evLoc)}: ${ev.detail}`);
        if (ev.snippet) {
          lines.push(`    ${dim(ev.snippet)}`);
        }
      }
      if (rule.evidence.length > 10) {
        lines.push(`  ${dim(`...and ${rule.evidence.length - 10} more evidence entries`)}`);
      }
    }
  }

  if (!hasInstructionFindings && report.ruleResults.length === 0 && summary.filesDiscovered > 0) {
    lines.push('');
    lines.push(`${green('✓')} No duplicates, conflicts, or vague instructions detected.`);
  }

  if (report.warnings.length > 0) {
    lines.push('## Warnings');
    lines.push('');
    for (const warn of report.warnings) {
      lines.push(`- ${warn}`);
    }
    lines.push('');
  }

  if (report.errors.length > 0) {
    lines.push('');
    lines.push(red('Execution errors:'));
    for (const err of report.errors) {
      lines.push(`- ${err}`);
    }
  }

  const totalConflicts = summary.confirmedConflicts + summary.possibleConflicts;
  lines.push('');
  lines.push(bold('Summary:'));
  lines.push(
    `${totalConflicts} potential ${totalConflicts === 1 ? 'conflict' : 'conflicts'} (${summary.confirmedConflicts} confirmed)`,
  );
  lines.push(
    `${summary.vagueInstructions} vague ${summary.vagueInstructions === 1 ? 'instruction' : 'instructions'}`,
  );
  lines.push(`${summary.duplicates} ${summary.duplicates === 1 ? 'duplicate' : 'duplicates'}`);
  lines.push(
    `${summary.rulesPassed} rule ${summary.rulesPassed === 1 ? 'check' : 'checks'} passed, ${summary.rulesFailed} failed, ${summary.rulesWarning} warning, ${summary.rulesUnknown} unknown`,
  );
  lines.push(
    `${summary.executionErrors} execution ${summary.executionErrors === 1 ? 'error' : 'errors'}`,
  );
  lines.push('');
  lines.push(dim('Run with --format json for machine-readable output.'));

  return lines.join('\n');
}

export function formatJsonReport(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

export function formatMarkdownReport(report: AuditReport): string {
  const { summary } = report;
  const lines: string[] = [];

  lines.push('# RuleCheck Audit Report');
  lines.push('');
  lines.push(`- **Generated at:** ${report.generatedAt}`);
  lines.push(`- **Instruction files discovered:** ${summary.filesDiscovered}`);
  lines.push(`- **Instructions analyzed:** ${summary.instructionsAnalyzed}`);
  lines.push(`- **Mode:** ${report.changedOnly ? 'Changed files only' : 'Full repository'}`);
  lines.push('');

  lines.push('## Instruction Classification');
  lines.push('');
  lines.push('| Classification | Count |');
  lines.push('|---|---:|');
  lines.push(`| Enforceable | ${summary.classifications.enforceable} |`);
  lines.push(`| AI-assisted | ${summary.classifications['ai-assisted']} |`);
  lines.push(`| Ambiguous | ${summary.classifications.ambiguous} |`);
  lines.push(`| Unsupported | ${summary.classifications.unsupported} |`);
  lines.push('');

  lines.push('## Discovered Files');
  lines.push('');
  if (report.discoveredFiles.length === 0) {
    lines.push('_No supported AI instruction files were discovered._');
  } else {
    for (const file of report.discoveredFiles) {
      lines.push(`- \`${file.relativePath}\` (${file.format}, ${file.lineCount} lines)`);
      for (const warn of file.parseWarnings) {
        lines.push(`  - Warning: ${warn}`);
      }
    }
  }
  lines.push('');

  lines.push('## Audit Findings');
  lines.push('');
  lines.push(
    `- **Conflicts:** ${summary.confirmedConflicts} confirmed, ${summary.possibleConflicts} possible`,
  );
  lines.push(`- **Vague instructions:** ${summary.vagueInstructions}`);
  lines.push(`- **Duplicates:** ${summary.duplicates}`);
  lines.push('');

  if (report.conflicts.length > 0) {
    lines.push('### Potential Conflicts');
    lines.push('');
    for (const c of report.conflicts) {
      lines.push(
        `- **${c.status.toUpperCase()}** (${Math.round(c.confidence * 100)}%): \`${formatLoc(c.instructionA.location)}\` ("${c.instructionA.text}") vs \`${formatLoc(c.instructionB.location)}\` ("${c.instructionB.text}") — ${c.reason}`,
      );
    }
    lines.push('');
  }

  if (report.vagueInstructions.length > 0) {
    lines.push('### Vague Instructions');
    lines.push('');
    for (const v of report.vagueInstructions) {
      lines.push(`- \`${formatLoc(v.location)}\`: "${v.instruction}"`);
      lines.push(`  - **Why:** ${v.reason}`);
      lines.push(`  - **Suggested improvement:** "${v.suggestion}"`);
    }
    lines.push('');
  }

  if (report.duplicates.length > 0) {
    lines.push('### Duplicate Instructions');
    lines.push('');
    for (const d of report.duplicates) {
      const locs = d.instructions.map((i) => `\`${formatLoc(i.location)}\``).join(', ');
      lines.push(`- **${d.kind}** (${Math.round(d.similarity * 100)}%): ${locs} — ${d.reason}`);
    }
    lines.push('');
  }

  lines.push('## Deterministic Rule Checks');
  lines.push('');
  if (report.ruleResults.length === 0) {
    lines.push('_No deterministic rule checks were triggered by the repository instructions._');
  } else {
    lines.push('| Rule | Status | Checked Files | Details |');
    lines.push('|---|---|---:|---|');
    for (const rule of report.ruleResults) {
      lines.push(
        `| \`${rule.ruleId}\` | **${rule.status.toUpperCase()}** | ${rule.checkedFiles} | ${rule.message.replace(/\|/g, '\\|')} |`,
      );
    }
    lines.push('');

    for (const rule of report.ruleResults) {
      if (rule.evidence.length > 0) {
        lines.push(`### Evidence: ${rule.ruleName} (\`${rule.ruleId}\`)`);
        lines.push('');
        for (const ev of rule.evidence.slice(0, 25)) {
          const loc = ev.line ? `${ev.file}:${ev.line}` : ev.file;
          lines.push(`- \`${loc}\`: ${ev.detail}`);
        }
        lines.push('');
      }
    }
  }

  if (report.warnings.length > 0) {
    lines.push('## Warnings');
    lines.push('');
    for (const warn of report.warnings) {
      lines.push(`- ${warn}`);
    }
    lines.push('');
  }

  if (report.errors.length > 0) {
    lines.push('## Execution Errors');
    lines.push('');
    for (const err of report.errors) {
      lines.push(`- ${err}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
