import { readAppStorage, writeAppStorage } from './storage.js';

const LEGACY_KEY = 'arc_regression_tests';
const LEGACY_MIGRATION_KEY = 'arc_regression_tests_project_migration';
//
function projectKey(projectId) {
  return `arc_project_${encodeURIComponent(String(projectId || ''))}_regression_tests`;
}

function parseTests(value) {
  try {
    const parsed = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function readProjectRegressionTests(projectId) {
  if (!projectId) return [];
  const scoped = readAppStorage(projectKey(projectId));
  if (scoped !== null) return parseTests(scoped);
  if (readAppStorage(LEGACY_MIGRATION_KEY) === '1') return [];
  const legacyTests = parseTests(readAppStorage(LEGACY_KEY));
  if (legacyTests.length) writeProjectRegressionTests(projectId, legacyTests);
  writeAppStorage(LEGACY_MIGRATION_KEY, '1');
  return legacyTests;
}

export function writeProjectRegressionTests(projectId, tests) {
  if (!projectId) return false;
  return writeAppStorage(projectKey(projectId), JSON.stringify(Array.isArray(tests) ? tests : []));
}
