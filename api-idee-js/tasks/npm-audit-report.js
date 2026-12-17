#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const excludedDirectories = new Set(['.git', 'dist', 'node_modules', 'target']);
const severityLevels = ['critical', 'high', 'moderate', 'low', 'info'];

function getOutputDirectory(args) {
  const index = args.indexOf('--output-dir');
  const option = args.find((arg) => arg.startsWith('--output-dir='));
  if (index !== -1 && args[index + 1]) {
    return path.resolve(args[index + 1]);
  }
  if (option) {
    return path.resolve(option.slice('--output-dir='.length));
  }
  return path.join(projectRoot, 'reports');
}

function getSeverityFilter(args) {
  const requested = [];
  args.forEach((arg, index) => {
    if (arg === '--severity') {
      if (!args[index + 1] || args[index + 1].startsWith('--')) {
        throw new Error('--severity requires a comma-separated severity list.');
      }
      requested.push(...args[index + 1].split(','));
    } else if (arg.startsWith('--severity=')) {
      requested.push(...arg.slice('--severity='.length).split(','));
    }
  });

  if (requested.length === 0) {
    return severityLevels;
  }
  if (requested.includes('all')) {
    if (requested.length > 1) {
      throw new Error('Use all by itself or specify one or more severity levels.');
    }
    return severityLevels;
  }

  const invalid = requested.filter((severity) => !severityLevels.includes(severity));
  if (invalid.length > 0) {
    throw new Error(
      `Invalid severity: ${invalid.join(', ')}. Use ${severityLevels.join(', ')} or all.`,
    );
  }

  return severityLevels.filter((severity) => requested.includes(severity));
}

function findLockfileDirectories(directory, results = []) {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  if (entries.some((entry) => entry.isFile() && entry.name === 'package-lock.json')) {
    results.push(directory);
  }

  entries
    .filter((entry) => entry.isDirectory() && !excludedDirectories.has(entry.name))
    .forEach((entry) => findLockfileDirectories(path.join(directory, entry.name), results));

  return results;
}

function runAudit(directory) {
  return new Promise((resolve, reject) => {
    execFile('npm', ['audit', '--json'], {
      cwd: directory,
      maxBuffer: 50 * 1024 * 1024,
      timeout: 5 * 60 * 1000,
    }, (error, stdout, stderr) => {
      let result;
      try {
        result = JSON.parse(stdout);
      } catch {
        reject(new Error(
          `npm audit failed in ${path.relative(projectRoot, directory) || '.'}: `
          + `${stderr.trim() || (error && error.message) || 'Invalid JSON output'}`,
        ));
        return;
      }

      if (result.error) {
        reject(new Error(
          `npm audit failed in ${path.relative(projectRoot, directory) || '.'}: `
          + `${result.error.summary || result.error.message || JSON.stringify(result.error)}`,
        ));
        return;
      }

      resolve({
        directory: path.relative(projectRoot, directory) || '.',
        result,
      });
    });
  });
}

function extractCves(value) {
  const matches = String(value || '').match(/\bCVE-\d{4}-\d{4,}\b/gi) || [];
  return [...new Set(matches.map((cve) => cve.toUpperCase()))];
}

function normalizeGhsaId(ghsa) {
  return ghsa.replace(/^ghsa/i, 'GHSA');
}

function collectFindings(audits) {
  const findings = new Map();
  audits.forEach((audit) => {
    Object.entries(audit.result.vulnerabilities || {}).forEach(([packageName, vulnerability]) => {
      const advisories = vulnerability.via.length > 0
        ? vulnerability.via
        : [{ title: packageName }];

      advisories.forEach((advisory) => {
        const detail = typeof advisory === 'string'
          ? { title: advisory }
          : advisory;
        const title = detail.title || detail.name || packageName;
        const url = detail.url || '';
        const key = `${vulnerability.severity}|${packageName}|${url}|${title}`;
        const finding = findings.get(key) || {
          severity: vulnerability.severity,
          package: packageName,
          affectedRange: vulnerability.range || '',
          direct: vulnerability.isDirect,
          advisory: title,
          url,
          cves: [],
          cveSources: {},
          packageTrees: [],
          fixAvailable: vulnerability.fixAvailable,
        };

        extractCves(`${title} ${url} ${detail.source || ''}`).forEach((cve) => {
          finding.cves = [...new Set([...finding.cves, cve])];
          finding.cveSources[cve] = 'npm audit';
        });
        finding.packageTrees.push(audit.directory);
        findings.set(key, finding);
      });
    });
  });

  return [...findings.values()]
    .map((finding) => ({
      ...finding,
      packageTrees: [...new Set(finding.packageTrees)].sort(),
    }))
    .sort((a, b) => (
      ['critical', 'high', 'moderate', 'low', 'info'].indexOf(a.severity)
        - ['critical', 'high', 'moderate', 'low', 'info'].indexOf(b.severity)
      || a.package.localeCompare(b.package)
      || a.advisory.localeCompare(b.advisory)
    ));
}

async function lookupOsvAliases(ghsa) {
  try {
    const response = await fetch(`https://api.osv.dev/v1/vulns/${ghsa}`);
    if (response.status === 404) {
      return { ghsa, status: 'not-found', cves: [] };
    }
    if (!response.ok) {
      return { ghsa, status: `http-${response.status}`, cves: [] };
    }

    const advisory = await response.json();
    return {
      ghsa,
      status: 'found',
      cves: (advisory.aliases || []).filter((alias) => /^CVE-\d{4}-\d{4,}$/i.test(alias)),
    };
  } catch (error) {
    return {
      ghsa,
      status: 'error',
      error: error.message,
      cves: [],
    };
  }
}

async function enrichWithOsv(findings) {
  const ghsaIds = [...new Set(findings
    .map((finding) => `${finding.url} ${finding.advisory}`.match(/GHSA-[a-z0-9-]+/i)?.[0])
    .filter(Boolean)
    .map(normalizeGhsaId))];
  const concurrency = 4;
  const lookupGroups = Array.from(
    { length: Math.min(concurrency, ghsaIds.length) },
    (_group, groupIndex) => ghsaIds.filter(
      (_ghsa, index) => index % concurrency === groupIndex,
    ),
  );
  const lookups = (await Promise.all(lookupGroups.map((group) => Promise.all(
    group.map((ghsa) => lookupOsvAliases(ghsa)),
  )))).flat();
  const aliasesByGhsa = new Map(lookups.map((lookup) => [lookup.ghsa, lookup]));

  const enrichedFindings = findings.map((finding) => {
    const ghsa = `${finding.url} ${finding.advisory}`.match(/GHSA-[a-z0-9-]+/i)?.[0];
    const lookup = ghsa && aliasesByGhsa.get(normalizeGhsaId(ghsa));
    if (!lookup) {
      return {
        ...finding,
        cveStatus: finding.cves.length > 0 ? 'found in npm audit' : 'no CVE identifier reported',
      };
    }

    const cves = [...new Set([...finding.cves, ...lookup.cves])];
    const cveSources = {
      ...finding.cveSources,
      ...Object.fromEntries(lookup.cves.map((cve) => [cve, 'OSV'])),
    };
    let cveStatus = `OSV lookup ${lookup.status}`;
    if (cves.length > 0) {
      cveStatus = 'found';
    } else if (lookup.status === 'found') {
      cveStatus = 'not listed by npm audit or OSV';
    }

    return {
      ...finding,
      cves,
      cveSources,
      cveStatus,
    };
  });

  return { findings: enrichedFindings, lookups };
}

function markdownCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function formatFix(fixAvailable) {
  if (fixAvailable === true) return 'Available (npm audit fix)';
  if (fixAvailable && typeof fixAvailable === 'object') {
    return `Available: ${fixAvailable.name}@${fixAvailable.version}`;
  }
  return 'No automatic fix reported';
}

function createMarkdown(audits, findings, generatedAt, severityFilter) {
  const totals = audits.reduce((summary, audit) => {
    const vulnerabilities = audit.result.metadata?.vulnerabilities || {};
    const selectedTotal = severityFilter.reduce(
      (total, severity) => total + (vulnerabilities[severity] || 0),
      0,
    );
    return ['critical', 'high', 'moderate', 'low', 'info', 'total'].reduce(
      (accumulator, severity) => {
        let count = 0;
        if (severity === 'total') {
          count = selectedTotal;
        } else if (severityFilter.includes(severity)) {
          count = vulnerabilities[severity] || 0;
        }
        return {
          ...accumulator,
          [severity]: (summary[severity] || 0) + count,
        };
      },
      summary,
    );
  }, {});
  const lines = [
    '# npm audit report',
    '',
    `Generated: ${generatedAt}`,
    '',
    `Audited ${audits.length} package lockfiles. Severity filter: ${severityFilter.join(', ')}. Counts are summed across lockfiles; the table combines duplicate advisories across package trees.`,
    '',
    '| Severity | Critical | High | Moderate | Low | Info | Total |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    `| Selected severities | ${totals.critical || 0} | ${totals.high || 0} | ${totals.moderate || 0} | ${totals.low || 0} | ${totals.info || 0} | ${totals.total || 0} |`,
    '',
    '## Findings',
    '',
    '| Severity | Package | Affected range | CVE | Advisory | Package trees | Fix |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];

  findings.forEach((finding) => {
    const advisory = finding.url
      ? `[${markdownCell(finding.advisory)}](${encodeURI(finding.url)})`
      : markdownCell(finding.advisory);
    const cells = [
      finding.severity,
      finding.package,
      finding.affectedRange || 'Not specified',
      finding.cves.length > 0
        ? finding.cves.map((cve) => `${cve} (${finding.cveSources[cve]})`).join(', ')
        : finding.cveStatus,
      advisory,
      finding.packageTrees.join(', '),
      formatFix(finding.fixAvailable),
    ].map(markdownCell);
    lines.push(`| ${cells.join(' | ')} |`);
  });

  lines.push('', '## Audited package trees', '');
  audits.forEach((audit) => lines.push(`- ${audit.directory}`));
  lines.push(
    '',
    '> CVE identifiers are collected from npm audit metadata and OSV aliases for GitHub advisories. Findings without one are marked accordingly; some advisories have no CVE assigned.',
    '',
  );
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write('Usage: npm run audit:report [-- --severity <levels> --output-dir <directory>]\n');
    process.stdout.write(`Severity levels: ${severityLevels.join(', ')}, all (default).\n`);
    process.stdout.write('Pass multiple levels as a comma-separated list, e.g. --severity critical,high.\n');
    return;
  }

  const severityFilter = getSeverityFilter(args);
  const directories = findLockfileDirectories(projectRoot).sort();
  if (directories.length === 0) {
    throw new Error(`No package-lock.json files found under ${projectRoot}`);
  }

  const audits = [];
  const concurrency = 4;
  const workerCount = Math.min(concurrency, directories.length);
  await Promise.all(Array.from({ length: workerCount }, (_worker, workerIndex) => {
    const assignedDirectories = directories.filter(
      (_directory, directoryIndex) => directoryIndex % workerCount === workerIndex,
    );
    return Promise.all(assignedDirectories.map(async (directory) => {
      const audit = await runAudit(directory);
      audits.push(audit);
      process.stdout.write(`Audited ${audit.directory}\n`);
    }));
  }));
  audits.sort((a, b) => a.directory.localeCompare(b.directory));

  const generatedAt = new Date().toISOString();
  const date = generatedAt.slice(0, 10);
  const selectedFindings = collectFindings(audits)
    .filter((finding) => severityFilter.includes(finding.severity));
  const { findings, lookups: osvLookups } = await enrichWithOsv(selectedFindings);
  const filteredAudits = audits.map((audit) => {
    const vulnerabilities = Object.fromEntries(
      Object.entries(audit.result.vulnerabilities || {})
        .filter(([, vulnerability]) => severityFilter.includes(vulnerability.severity)),
    );
    const allCounts = audit.result.metadata?.vulnerabilities || {};
    const selectedTotal = severityFilter.reduce(
      (total, severity) => total + (allCounts[severity] || 0),
      0,
    );
    const counts = Object.fromEntries(
      [...severityLevels, 'total'].map((severity) => {
        let count = 0;
        if (severity === 'total') {
          count = selectedTotal;
        } else if (severityFilter.includes(severity)) {
          count = allCounts[severity] || 0;
        }
        return [severity, count];
      }),
    );
    return {
      directory: audit.directory,
      metadata: { vulnerabilities: counts },
      vulnerabilities,
    };
  });
  const outputDirectory = getOutputDirectory(args);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const severitySuffix = severityFilter.length === severityLevels.length
    ? ''
    : `-${severityFilter.join('-')}`;
  const markdownPath = path.join(outputDirectory, `npm-audit-${date}${severitySuffix}.md`);
  const jsonPath = path.join(outputDirectory, `npm-audit-${date}${severitySuffix}.json`);
  fs.writeFileSync(markdownPath, createMarkdown(audits, findings, generatedAt, severityFilter));
  fs.writeFileSync(
    jsonPath,
    `${JSON.stringify({
      generatedAt,
      severityFilter,
      audits: filteredAudits,
      findings,
      osvLookups,
    }, null, 2)}\n`,
  );

  process.stdout.write(`\nFound ${findings.length} combined advisory/package findings.\n`);
  process.stdout.write(`Markdown report: ${markdownPath}\n`);
  process.stdout.write(`JSON report: ${jsonPath}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
