import fs from 'node:fs';
import path from 'node:path';
import * as core from '@actions/core';
import {
  ConfigValidationError,
  formatJsonReport,
  formatMarkdownReport,
  runAudit,
  type AuditReport,
} from '@rulecheck/core';
import { createBuiltinRules } from '@rulecheck/rules';

export const ACTION_VERSION = '0.1.0';

export type FailOnThreshold = 'error' | 'warning' | 'none';

export interface ActionInputs {
  workingDirectory: string;
  configPath?: string;
  changedOnly: boolean;
  failOn: FailOnThreshold;
  reportFormat: 'markdown' | 'json' | 'both';
  outputFile?: string;
}

export function resolveEffectiveExitCode(
  report: AuditReport,
  threshold: FailOnThreshold,
): 0 | 1 | 2 {
  if (report.errors.length > 0) {
    return 2;
  }
  if (threshold === 'none') {
    return 0;
  }
  if (threshold === 'warning') {
    const hasActionable =
      report.exitCode === 1 ||
      report.summary.rulesFailed > 0 ||
      report.summary.rulesWarning > 0 ||
      report.summary.confirmedConflicts > 0 ||
      report.summary.possibleConflicts > 0 ||
      report.summary.vagueInstructions > 0 ||
      report.summary.duplicates > 0;
    return hasActionable ? 1 : 0;
  }
  return report.exitCode;
}

export async function runGitHubAction(inputs: ActionInputs): Promise<{
  exitCode: 0 | 1 | 2;
  report: AuditReport;
  markdown: string;
  json: string;
}> {
  const cwd = path.resolve(inputs.workingDirectory || '.');
  const report = await runAudit({
    cwd,
    ...(inputs.configPath ? { configPath: inputs.configPath } : {}),
    changedOnly: inputs.changedOnly,
    rules: createBuiltinRules(),
  });

  const markdown = formatMarkdownReport(report);
  const json = formatJsonReport(report);
  const exitCode = resolveEffectiveExitCode(report, inputs.failOn);

  if (inputs.outputFile) {
    const outPath = path.resolve(cwd, inputs.outputFile);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    if (inputs.reportFormat === 'json' || outPath.endsWith('.json')) {
      fs.writeFileSync(outPath, `${json}\n`, 'utf8');
    } else {
      fs.writeFileSync(outPath, `${markdown}\n`, 'utf8');
    }
  }

  return { exitCode, report, markdown, json };
}

function parseFailOn(raw: string): FailOnThreshold {
  const val = raw.trim().toLowerCase();
  if (val === 'error' || val === 'warning' || val === 'none') {
    return val;
  }
  throw new ConfigValidationError(
    `Invalid "fail-on" input "${raw}". Expected "error", "warning", or "none".`,
  );
}

function parseReportFormat(raw: string): 'markdown' | 'json' | 'both' {
  const val = raw.trim().toLowerCase();
  if (val === 'markdown' || val === 'json' || val === 'both') {
    return val;
  }
  throw new ConfigValidationError(
    `Invalid "report-format" input "${raw}". Expected "markdown", "json", or "both".`,
  );
}

async function main(): Promise<void> {
  try {
    const workingDirectory = core.getInput('working-directory') || '.';
    const configPath = core.getInput('config') || undefined;
    const changedOnly = core.getInput('changed-only').toLowerCase() === 'true';
    const failOn = parseFailOn(core.getInput('fail-on') || 'error');
    const reportFormat = parseReportFormat(core.getInput('report-format') || 'markdown');
    const outputFile = core.getInput('output-file') || undefined;

    const result = await runGitHubAction({
      workingDirectory,
      ...(configPath ? { configPath } : {}),
      changedOnly,
      failOn,
      reportFormat,
      ...(outputFile ? { outputFile } : {}),
    });

    core.setOutput('exit-code', String(result.exitCode));
    core.setOutput('instructions-analyzed', String(result.report.summary.instructionsAnalyzed));
    core.setOutput('rules-failed', String(result.report.summary.rulesFailed));

    if (reportFormat === 'markdown' || reportFormat === 'both') {
      core.setOutput('report-markdown', result.markdown);
    }
    if (reportFormat === 'json' || reportFormat === 'both') {
      core.setOutput('report-json', result.json);
    }

    await core.summary.addRaw(result.markdown, true).write();
    core.info(
      `RuleCheck analyzed ${result.report.summary.instructionsAnalyzed} instruction(s) across ${result.report.summary.filesDiscovered} file(s).`,
    );

    if (result.exitCode === 1) {
      core.setFailed(
        `RuleCheck failed with ${result.report.summary.rulesFailed} rule failure(s) (threshold: ${failOn}).`,
      );
    } else if (result.exitCode === 2) {
      core.setFailed('RuleCheck encountered execution or configuration errors.');
    }
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      core.setFailed(`Configuration error: ${error.message}`);
      process.exitCode = 2;
      return;
    }
    core.setFailed(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}

// Run automatically only when invoked as a GitHub Action entrypoint
if (process.env['GITHUB_ACTIONS'] === 'true') {
  void main();
}
