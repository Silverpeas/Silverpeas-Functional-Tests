import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestError,
} from '@playwright/test/reporter';

/**
 * Playwright reporter writing a summary of a run in a single Markdown file: the tests that passed,
 * the ones that passed only after a retry (flaky), the skipped ones and the ones that failed. For
 * each failed test, the errors are given with the obtained value against the expected one, as
 * reported by the assertions. Used by the continuous integration as the report of the functional
 * tests kept with the job.
 *
 * Option outputFile: the path of the report, relative to the directory of the configuration
 * (by default reports/functional-tests-report.md).
 */
export default class SummaryReporter implements Reporter {
  private readonly outputFile: string;
  private rootDir = '';
  private configDir = process.cwd();
  private suite?: Suite;
  private readonly globalErrors: TestError[] = [];

  constructor(options: { outputFile?: string } = {}) {
    this.outputFile = options.outputFile ?? 'reports/functional-tests-report.md';
  }

  printsToStdio(): boolean {
    return false;
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.rootDir = config.rootDir;
    if (config.configFile) {
      this.configDir = path.dirname(config.configFile);
    }
    this.suite = suite;
  }

  onError(error: TestError): void {
    this.globalErrors.push(error);
  }

  onEnd(result: FullResult): void {
    const tests = this.suite?.allTests() ?? [];
    const failed = tests.filter(t => t.outcome() === 'unexpected');
    const flaky = tests.filter(t => t.outcome() === 'flaky');
    const passed = tests.filter(t => t.outcome() === 'expected');
    const skipped = tests.filter(t => t.outcome() === 'skipped');

    const lines: string[] = [];
    lines.push('# Functional tests of Silverpeas', '');
    if (process.env.SILVERPEAS_VERSION) {
      lines.push(`- Version of Silverpeas: ${process.env.SILVERPEAS_VERSION}`);
    }
    lines.push(
      `- Run on: ${result.startTime.toISOString()}`,
      `- Duration: ${formatDuration(result.duration)}`,
      `- Status: ${result.status.toUpperCase()}`,
      '',
      '| Tests | Passed | Flaky | Failed | Skipped |',
      '|------:|-------:|------:|-------:|--------:|',
      `| ${tests.length} | ${passed.length} | ${flaky.length} | ${failed.length} | ${skipped.length} |`,
      '',
    );

    if (this.globalErrors.length > 0) {
      lines.push('## Errors outside of the tests', '');
      this.globalErrors.forEach(e => lines.push(...this.formatError(e)));
    }

    lines.push(`## Failed tests (${failed.length})`, '');
    if (failed.length === 0) {
      lines.push('None.', '');
    }
    for (const test of failed) {
      const last = test.results[test.results.length - 1];
      lines.push(`### ${this.title(test)}`, '');
      lines.push(
        `- Location: ${this.location(test)}`,
        `- Status: ${last?.status ?? 'unknown'} (expected: ${test.expectedStatus})`,
        `- Attempts: ${test.results.length}`,
        '',
      );
      (last?.errors ?? []).forEach(e => lines.push(...this.formatError(e)));
    }

    if (flaky.length > 0) {
      lines.push(`## Flaky tests (${flaky.length}): passed after a retry`, '');
      for (const test of flaky) {
        lines.push(`### ${this.title(test)}`, '', `- Location: ${this.location(test)}`, '');
        const firstFailure = test.results.find(r => r.status !== 'passed');
        (firstFailure?.errors ?? []).forEach(e => lines.push(...this.formatError(e)));
      }
    }

    lines.push(`## Passed tests (${passed.length})`, '');
    passed.forEach(t => lines.push(`- ${this.title(t)}`));
    lines.push('');

    if (skipped.length > 0) {
      lines.push(`## Skipped tests (${skipped.length})`, '');
      skipped.forEach(t => lines.push(`- ${this.title(t)}`));
      lines.push('');
    }

    const file = path.resolve(this.configDir, this.outputFile);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, lines.join('\n'));
  }

  /** The title of the test prefixed by its file and by the titles of its enclosing groups. */
  private title(test: TestCase): string {
    // titlePath: root suite, project, file, groups..., test
    const titles = test.titlePath().slice(3);
    return `${this.relative(test.location.file)} › ${titles.join(' › ')}`;
  }

  private location(test: TestCase): string {
    return `${this.relative(test.location.file)}:${test.location.line}`;
  }

  private relative(file: string): string {
    return path.relative(this.rootDir, file);
  }

  /** The error message, with the expected and received values, and the code where it occurred. */
  private formatError(error: TestError): string[] {
    const lines: string[] = [];
    const message = stripAnsi(error.message ?? error.value ?? 'Unknown error').trim();
    lines.push('````text', message, '````', '');
    if (error.location) {
      lines.push(`At ${this.relative(error.location.file)}:${error.location.line}`, '');
    }
    if (error.snippet) {
      lines.push('````text', stripAnsi(error.snippet), '````', '');
    }
    return lines;
  }
}

function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
}

function formatDuration(millis: number): string {
  const seconds = Math.round(millis / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}
