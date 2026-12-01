import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { dataDir } from '../storage.js';
import { serverConfig } from '../config.js';
import { getStarterProject } from './StarterProjects.js';
import { compareArcStudioVersions, currentArcStudioVersion, projectVersionAge } from '../versioning/arcProjectCompatibility.js';
import { withIntegrity, verifyIntegrity } from './Integrity.js';
import { createArcArchive, readArcArchive, validateArcAttachments } from './ArcArchive.js';
import { createArcArchiveStream, createEncryptedArcProjectArchiveStream } from './ArcArchiveStream.js';
import { ProjectMediaStore } from '../engine/ProjectMediaStore.js';

const registryPath = path.join(dataDir, 'projects.json');
const projectRoot = path.resolve(process.env.ARC_PROJECTS_DIR?.trim() || path.join(dataDir, 'projects'));
const projectFiles = ['graphs.json', 'graph-library.json', 'bot-config.json', 'statistics.json', 'embeds.json', 'project-variables.json', 'media-assets.json'];
const nonGraphProjectFiles = projectFiles.filter((filename) => filename !== 'graphs.json');
const DEFAULT_MAX_PROJECTS = 10;
const PROJECT_EXPORT_KDF = Object.freeze({ N: 131072, r: 8, p: 1 });
const PROJECT_EXPORT_AAD = 'arc-studio-encrypted-project-v1';
const MAX_PROJECT_DATA_DEPTH = 40;
//
function assertProjectDataDepth(value) {
  const pending = [{ value, depth: 0 }];
  const visited = new WeakSet();
  while (pending.length) {
    const current = pending.pop();
    if (!current.value || typeof current.value !== 'object') continue;
    if (current.depth > MAX_PROJECT_DATA_DEPTH) throw new RangeError('Project data is nested too deeply to export.');
    if (visited.has(current.value)) throw new TypeError('Project data contains circular references and cannot be exported.');
    visited.add(current.value);
    for (const child of Object.values(current.value)) {
      if (child && typeof child === 'object') pending.push({ value: child, depth: current.depth + 1 });
    }
  }
}

function normalizeExportPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 1024) throw new TypeError('Use an export password between 12 and 1,024 characters.');
  return password;
}

async function encryptProjectBundle(bundle, password) {
  normalizeExportPassword(password);
  const plaintext = await createArcArchive(bundle);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(password, salt, 32, { ...PROJECT_EXPORT_KDF, maxmem: 256 * 1024 * 1024 });
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(PROJECT_EXPORT_AAD));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    format: 'arc-project-encrypted', version: 3, cipher: 'aes-256-gcm', kdf: 'scrypt', ...PROJECT_EXPORT_KDF,
    salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: ciphertext.toString('base64')
  };
}

async function decryptProjectBundle(envelope, password) {
  normalizeExportPassword(password);
  if (!envelope || envelope.format !== 'arc-project-encrypted' || envelope.version !== 3 || envelope.cipher !== 'aes-256-gcm'
    || envelope.kdf !== 'scrypt' || envelope.N !== PROJECT_EXPORT_KDF.N || envelope.r !== PROJECT_EXPORT_KDF.r || envelope.p !== PROJECT_EXPORT_KDF.p) {
    throw new TypeError('This encrypted project format is not supported.');
  }
  try {
    const salt = Buffer.from(envelope.salt, 'base64');
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const data = Buffer.from(envelope.data, 'base64');
    if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16) throw new Error('Invalid encrypted project data.');
    const key = scryptSync(password, salt, 32, { ...PROJECT_EXPORT_KDF, maxmem: 256 * 1024 * 1024 });
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(PROJECT_EXPORT_AAD));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(data), decipher.final()]);
    const bundle = await readArcArchive(plaintext, 'arc-project');
    if (!bundle || bundle.format !== 'arc-project') throw new Error('Invalid project payload.');
    return bundle;
  } catch {
    throw new Error('The password is incorrect or the encrypted project file is damaged.');
  }
}

function cleanName(value) {
  const name = String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 64);
  if (!name) throw new TypeError('Enter a project name.');
  return name;
}

function projectLimitError(maxProjects) {
  const error = new RangeError(`This workspace has reached its ${maxProjects}-project limit.`);
  error.code = 'PROJECT_LIMIT_REACHED';
  return error;
}

function normalizedName(value) {
  return String(value || '').normalize('NFKC').trim().toLowerCase();
}

function writeStarterFiles(destination, starter) {
  const files = starter?.files;
  if (!files || typeof files !== 'object') throw new TypeError('The selected project starter is invalid.');
  const temporaryFiles = [];
  try {
    for (const filename of projectFiles) {
      const fallback = filename === 'graphs.json'
        ? { graphs: [], deletedIds: [] }
        : filename === 'graph-library.json'
          ? { defaultGraphId: '', templates: [], snapshots: [] }
          : filename === 'embeds.json' || filename === 'project-variables.json' || filename === 'media-assets.json' ? [] : {};
      const value = Object.hasOwn(files, filename) ? structuredClone(files[filename]) : fallback;
      const temporaryPath = path.join(destination, `.${filename}.tmp`);
      fs.writeFileSync(temporaryPath, JSON.stringify(value, null, 2), { mode: 0o600 });
      temporaryFiles.push([temporaryPath, path.join(destination, filename)]);
    }
    for (const [temporaryPath, targetPath] of temporaryFiles) fs.renameSync(temporaryPath, targetPath);
  } catch (error) {
    for (const [temporaryPath] of temporaryFiles) {
      try { fs.rmSync(temporaryPath, { force: true }); } catch {}
    }
    throw error;
  }
}

function migrateLegacyProjectFiles(destination) {
  for (const filename of projectFiles) {
    const source = path.join(dataDir, filename);
    if (!fs.existsSync(source)) continue;
    const target = path.join(destination, filename);
    if (fs.existsSync(target)) {
      if (!fs.readFileSync(source).equals(fs.readFileSync(target))) {
        console.warn(`The legacy ${filename} differs from the project copy. ARC Studio will use ${target} and keep the legacy file at ${source} for recovery.`);
        continue;
      }
    } else {
      const temporary = path.join(destination, `.${filename}.legacy-migration.tmp`);
      try {
        fs.copyFileSync(source, temporary);
        if (!fs.readFileSync(source).equals(fs.readFileSync(temporary))) throw new Error('The copied file did not match the original.');
        fs.renameSync(temporary, target);
      } catch (error) {
        try { fs.rmSync(temporary, { force: true }); } catch {}
        throw new Error(`Could not move legacy project data into Documents/ARC Studio: ${error.message}`);
      }
    }
    fs.rmSync(source);
  }
}

function readProjectGraphs(directory) {
  const graphDirectory = path.join(directory, 'graphs');
  const graphs = [];
  let deletedIds = [];
  try {
    const entries = fs.readdirSync(graphDirectory, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !/^[A-Za-z0-9_-]{1,160}\.arcgraph$/.test(entry.name)) continue;
      const graph = JSON.parse(fs.readFileSync(path.join(graphDirectory, entry.name), 'utf8'));
      if (graph && typeof graph.id === 'string' && `${graph.id}.arcgraph` === entry.name && Array.isArray(graph.nodes) && Array.isArray(graph.connections)) graphs.push(graph);
    }
    try {
      const index = JSON.parse(fs.readFileSync(path.join(graphDirectory, 'index.json'), 'utf8'));
      if (Array.isArray(index.deletedIds)) deletedIds = index.deletedIds.filter((id) => typeof id === 'string');
    } catch {}
  } catch {}
  if (graphs.length || fs.existsSync(graphDirectory)) return { graphs, deletedIds };
  try {
    const stored = JSON.parse(fs.readFileSync(path.join(directory, 'graphs.json'), 'utf8'));
    return { graphs: Array.isArray(stored) ? stored : Array.isArray(stored.graphs) ? stored.graphs : [], deletedIds: Array.isArray(stored.deletedIds) ? stored.deletedIds : [] };
  } catch { return { graphs: [], deletedIds: [] }; }
}

function separateGraphFiles(files) {
  const stored = files['graphs.json'];
  const graphs = Array.isArray(stored) ? stored : Array.isArray(stored?.graphs) ? stored.graphs : [];
  const deletedIds = Array.isArray(stored?.deletedIds) ? stored.deletedIds : [];
  delete files['graphs.json'];
  for (const graph of graphs) {
    if (!graph || typeof graph.id !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(graph.id)) throw new TypeError('A project graph has an invalid file ID.');
    files[`graphs/${graph.id}.arcgraph`] = graph;
  }
  if (deletedIds.length) files['graphs/index.json'] = { deletedIds };
}

function installGraphFiles(directory, files) {
  let graphEntries = Object.entries(files).filter(([filename]) => /^graphs\/[A-Za-z0-9_-]{1,160}\.arcgraph$/.test(filename));
  let index = files['graphs/index.json'];
  if (serverConfig.desktopMode && !graphEntries.length && index === undefined && Object.hasOwn(files, 'graphs.json')) {
    const stored = files['graphs.json'];
    const legacyGraphs = Array.isArray(stored) ? stored : Array.isArray(stored?.graphs) ? stored.graphs : [];
    graphEntries = legacyGraphs.map((graph) => [`graphs/${graph?.id}.arcgraph`, graph]);
    if (Array.isArray(stored?.deletedIds)) index = { deletedIds: stored.deletedIds };
  }
  if (!graphEntries.length && index === undefined) return false;
  const graphs = [];
  for (const [filename, graph] of graphEntries) {
    const id = filename.slice('graphs/'.length, -'.arcgraph'.length);
    if (!graph || typeof graph.id !== 'string' || graph.id !== id || !Array.isArray(graph.nodes) || !Array.isArray(graph.connections)) throw new TypeError(`Project graph ${id} is invalid.`);
    graphs.push(graph);
  }
  if (index !== undefined && (!index || typeof index !== 'object' || !Array.isArray(index.deletedIds))) throw new TypeError('The project graph index is invalid.');
  if (!serverConfig.desktopMode) {
    fs.writeFileSync(path.join(directory, 'graphs.json'), JSON.stringify({ graphs, deletedIds: index?.deletedIds || [] }, null, 2), { mode: 0o600 });
    return true;
  }
  const graphDirectory = path.join(directory, 'graphs');
  fs.mkdirSync(graphDirectory, { recursive: true, mode: 0o700 });
  for (const [filename, graph] of graphEntries) {
    const id = filename.slice('graphs/'.length, -'.arcgraph'.length);
    fs.writeFileSync(path.join(graphDirectory, `${id}.arcgraph`), JSON.stringify(graph, null, 2), { mode: 0o600 });
  }
  fs.writeFileSync(path.join(graphDirectory, 'index.json'), JSON.stringify({ deletedIds: index?.deletedIds || [] }, null, 2), { mode: 0o600 });
  try { fs.rmSync(path.join(directory, 'graphs.json'), { force: true }); } catch {}
  return true;
}

export class ProjectStore {
  constructor(options = {}) {
    this.projects = [];
    this.activeProjectId = '';
    this.importReservations = new Map();
    this.maxProjects = serverConfig.desktopMode ? null : DEFAULT_MAX_PROJECTS;
    this.load();
    if (options.activeProjectId && this.projects.some((project) => project.id === options.activeProjectId)) this.activeProjectId = options.activeProjectId;
  }

  load() {
    try {
      const saved = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
      if (Array.isArray(saved.projects)) {
        const ids = new Set();
        this.projects = saved.projects.filter((item) => {
          if (!item || !/^project_[a-f0-9-]{36}$/.test(item.id) || typeof item.name !== 'string' || ids.has(item.id)) return false;
          ids.add(item.id);
          return true;
        });
      }
      if (typeof saved.activeProjectId === 'string') this.activeProjectId = saved.activeProjectId;
      if (!serverConfig.desktopMode) {
        if (saved.maxProjects === null) this.maxProjects = null;
        else if (Number.isInteger(saved.maxProjects) && saved.maxProjects >= 1) this.maxProjects = saved.maxProjects;
      }
      for (const project of this.projects) {
        if (!Number.isInteger(project.idleDisconnectMinutes) || project.idleDisconnectMinutes < 0 || project.idleDisconnectMinutes > 1440) project.idleDisconnectMinutes = 15;
      }
    } catch {}
    if (!this.projects.length) {
      const hasLegacyData = projectFiles.filter((filename) => filename !== 'graph-library.json').some((filename) => {
        try { return fs.existsSync(path.join(dataDir, filename)); } catch { return false; }
      });
      const project = { id: `project_${randomUUID()}`, name: 'Default Project', createdAt: new Date().toISOString(), trusted: true, idleDisconnectMinutes: 15, ...(hasLegacyData ? {} : { emptyStart: true, pendingStarterChoice: true }) };
      this.projects = [project];
      this.activeProjectId = project.id;
      const destination = this.directory(project.id);
      fs.mkdirSync(destination, { recursive: true, mode: 0o700 });
      for (const filename of projectFiles) {
        const source = path.join(dataDir, filename);
        const target = path.join(destination, filename);
        try { if (fs.existsSync(source) && !fs.existsSync(target)) fs.copyFileSync(source, target); } catch {}
      }
      this.persist();
    }
    if (!this.projects.some((item) => item.id === this.activeProjectId)) this.activeProjectId = this.projects[0].id;
    if (serverConfig.desktopMode && this.projects.length) {
      const legacyProject = this.projects.find((project) => project.name === 'Default Project') || this.active();
      const legacyProjectDirectory = this.directory(legacyProject.id);
      fs.mkdirSync(legacyProjectDirectory, { recursive: true, mode: 0o700 });
      migrateLegacyProjectFiles(legacyProjectDirectory);
    }
    this.persist();
  }

  directory(id = this.activeProjectId) {
    if (!/^project_[a-f0-9-]{36}$/.test(String(id))) throw new TypeError('Invalid project ID.');
    return path.join(projectRoot, id);
  }

  persist() {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const temporary = `${registryPath}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify({ activeProjectId: this.activeProjectId, maxProjects: this.maxProjects, projects: this.projects }, null, 2), { mode: 0o600 });
    fs.renameSync(temporary, registryPath);
    try { fs.chmodSync(registryPath, 0o600); } catch {}
  }

  list() { return { projects: this.projects.map((project) => ({ ...project })), activeProjectId: this.activeProjectId, maxProjects: this.maxProjects }; }
  active() { return this.projects.find((project) => project.id === this.activeProjectId) || this.projects[0]; }

  projectImportReservations() {
    if (!(this.importReservations instanceof Map)) this.importReservations = new Map();
    return this.importReservations;
  }

  isProjectNameUnavailable(name, exceptId = '', exceptReservationId = '') {
    const normalized = normalizedName(name);
    return this.projects.some((project) => project.id !== exceptId && normalizedName(project.name) === normalized)
      || [...this.projectImportReservations()].some(([reservationId, reservedName]) => reservationId !== exceptReservationId && normalizedName(reservedName) === normalized);
  }

  assertUniqueName(name, exceptId = '', exceptReservationId = '') {
    if (this.isProjectNameUnavailable(name, exceptId, exceptReservationId)) {
      throw new TypeError('A project with this name already exists. Choose a different name.');
    }
  }

  suggestAvailableProjectName(name) {
    const base = cleanName(name);
    for (let number = 2; number <= this.projects.length + this.projectImportReservations().size + 2; number += 1) {
      const suffix = ` (${number})`;
      let stem = base.slice(0, 64 - suffix.length);
      if (/[\uD800-\uDBFF]$/.test(stem)) stem = stem.slice(0, -1);
      const candidate = cleanName(`${stem}${suffix}`);
      if (!this.isProjectNameUnavailable(candidate)) return candidate;
    }
    throw new RangeError('Could not suggest an available project name.');
  }

  resolveImportProjectName(bundle, requestedName, reservationId = '') {
    const sourceName = requestedName === undefined ? bundle?.project?.name || 'Imported Project' : requestedName;
    const name = cleanName(sourceName);
    if (this.isProjectNameUnavailable(name, '', reservationId)) {
      const error = new TypeError('A project with this name already exists. Choose a different name for the imported project.');
      error.code = 'PROJECT_NAME_CONFLICT';
      error.projectName = name;
      error.suggestedName = this.suggestAvailableProjectName(name);
      throw error;
    }
    return name;
  }

  reserveProjectImport(reservationId, bundle, requestedName) {
    if (typeof reservationId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(reservationId)) throw new TypeError('The project import session is invalid.');
    const reservations = this.projectImportReservations();
    if (reservations.has(reservationId)) return reservations.get(reservationId);
    if (this.maxProjects !== null && this.projects.length + reservations.size >= this.maxProjects) {
      throw projectLimitError(this.maxProjects);
    }
    const name = this.resolveImportProjectName(bundle, requestedName, reservationId);
    reservations.set(reservationId, name);
    return name;
  }

  releaseProjectImportReservation(reservationId) {
    return this.projectImportReservations().delete(reservationId);
  }

  renameProject(id, requestedName) {
    const project = this.projects.find((item) => item.id === id);
    if (!project) throw new Error('That project no longer exists.');
    const name = cleanName(requestedName);
    if (this.isProjectNameUnavailable(name, id)) {
      const error = new TypeError('A project with this name already exists. Choose a different name.');
      error.code = 'PROJECT_NAME_CONFLICT';
      throw error;
    }
    if (project.name === name) return { ...project };
    const previousName = project.name;
    project.name = name;
    try {
      this.persist();
    } catch (error) {
      project.name = previousName;
      throw error;
    }
    return { ...project };
  }

  create(name, starterId = 'blank', ownerId = '') {
    if (this.maxProjects !== null && this.projects.length + this.projectImportReservations().size >= this.maxProjects) throw projectLimitError(this.maxProjects);
    const starter = getStarterProject(starterId || 'blank');
    if (!starter) throw new TypeError('Choose one of the available project starters.');
    const projectName = cleanName(name);
    this.assertUniqueName(projectName);
    const project = { id: `project_${randomUUID()}`, name: projectName, createdAt: new Date().toISOString(), ...(ownerId ? { ownerId } : {}), emptyStart: true, trusted: true, idleDisconnectMinutes: 15 };
    const destination = this.directory(project.id);
    fs.mkdirSync(destination, { recursive: true, mode: 0o700 });
    try {
      writeStarterFiles(destination, starter);
      this.projects.push(project);
      this.persist();
      return { ...project };
    } catch (error) {
      this.projects = this.projects.filter((item) => item.id !== project.id);
      fs.rmSync(destination, { recursive: true, force: true });
      throw error;
    }
  }

  initializeFirstProject(name, starterId = 'blank', ownerId = '') {
    const project = this.projects.find((item) => item.pendingStarterChoice);
    if (!project) throw new Error('This workspace already has a project.');
    const starter = getStarterProject(starterId);
    if (!starter) throw new TypeError('Choose one of the available project starters.');
    const projectName = cleanName(name);
    this.assertUniqueName(projectName, project.id);
    const directory = this.directory(project.id);
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    writeStarterFiles(directory, starter);
    project.name = projectName;
    if (ownerId) project.ownerId = ownerId;
    project.emptyStart = true;
    project.pendingStarterChoice = false;
    project.trusted = true;
    this.persist();
    return { ...project };
  }

  setMaxProjects(value) {
    if (serverConfig.desktopMode) throw new TypeError('Local desktop workspaces do not have a project limit.');
    if (value !== null && (!Number.isInteger(value) || value < 1)) throw new TypeError('Set a whole-number project limit, or choose unlimited.');
    if (value !== null && this.projects.length + this.projectImportReservations().size > value) throw new RangeError('The project limit cannot be lower than the current projects and imports in progress.');
    this.maxProjects = value;
    this.persist();
    return this.maxProjects;
  }

  setIdleDisconnectMinutes(projectId, value) {
    if (serverConfig.desktopMode) throw new TypeError('Local desktop workspaces are exempt from idle disconnects.');
    if (!Number.isInteger(value) || value < 0 || value > 1440) throw new TypeError('Choose 0 (never) or a timeout from 1 to 1440 minutes.');
    const project = this.projects.find((item) => item.id === projectId);
    if (!project) throw new Error('That project no longer exists.');
    project.idleDisconnectMinutes = value;
    this.persist();
    return value;
  }

  getProjectGraphs(id) {
    return readProjectGraphs(this.directory(id));
  }

  exportProject(id, { includeSecrets = false, secretValueResolver = null, pluginRequirements = [], includeMediaData = true, mediaAssets = null, separateGraphFiles = false } = {}) {
    const project = this.projects.find((item) => item.id === id);
    if (!project) throw new Error('That project no longer exists.');
    const files = {};
    for (const filename of nonGraphProjectFiles) {
      try { files[filename] = JSON.parse(fs.readFileSync(path.join(this.directory(id), filename), 'utf8')); }
      catch { files[filename] = filename === 'graph-library.json' ? { templates: [], snapshots: [] } : ['embeds.json', 'project-variables.json', 'media-assets.json'].includes(filename) ? [] : {}; }
    }
    const graphStore = readProjectGraphs(this.directory(id));
    files['graphs.json'] = { graphs: graphStore.graphs, deletedIds: graphStore.deletedIds };
    const mediaStore = new ProjectMediaStore(this.directory(id));
    files['media-assets.json'] = includeMediaData ? mediaStore.getAll() : Array.isArray(mediaAssets) ? mediaAssets : mediaStore.list();
    assertProjectDataDepth(files);
    let sensitiveCount = 0;
    const defaultValueForType = (type) => type === 'number' ? 0 : type === 'boolean' ? false : type === 'array' ? [] : type === 'object' ? {} : '';
    const sanitizeVariables = (variables, scope, graphId, allowSecretValues = true) => variables.map((variable) => {
      if (!variable?.secret) return sanitizeSecretDefinitions(variable, scope, graphId, allowSecretValues);
      sensitiveCount += 1;
      const safe = { ...variable, secret: true, initialValue: defaultValueForType(variable.type || variable.valueType) };
      delete safe.secretStored;
      delete safe.secretValue;
      if (includeSecrets && allowSecretValues) {
        const secretValue = typeof secretValueResolver === 'function'
          ? secretValueResolver(scope, graphId, variable.id)
          : variable.secretValue;
        if (secretValue !== undefined) safe.secretValue = structuredClone(secretValue);
      }
      return safe;
    });
    const sanitizeSecretDefinitions = (value, scope = 'graph', graphId = '', allowSecretValues = true) => {
      if (Array.isArray(value)) return value.map((entry) => sanitizeSecretDefinitions(entry, scope, graphId, allowSecretValues));
      if (!value || typeof value !== 'object') return value;
      const currentGraphId = typeof value.id === 'string' && Array.isArray(value.nodes) ? value.id : graphId;
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
        if (key === 'variables' && Array.isArray(entry)) return [key, sanitizeVariables(entry, scope, currentGraphId, allowSecretValues)];
        if (key === 'snapshots' && Array.isArray(entry)) return [key, entry.map((snapshot) => sanitizeSecretDefinitions(snapshot, scope, graphId, false))];
        if (key === 'graphId' && typeof entry === 'string') return [key, entry];
        if (key === 'graph' && entry && typeof entry === 'object') {
          const snapshotGraphId = typeof value.graphId === 'string' ? value.graphId : graphId;
          return [key, sanitizeSecretDefinitions(entry, scope, snapshotGraphId, allowSecretValues)];
        }
        return [key, sanitizeSecretDefinitions(entry, scope, currentGraphId, allowSecretValues)];
      }));
    };
    for (const filename of projectFiles) {
      files[filename] = filename === 'project-variables.json' && Array.isArray(files[filename])
        ? sanitizeVariables(files[filename], 'project', '')
        : sanitizeSecretDefinitions(files[filename]);
    }
    const redact = (value) => {
      if (Array.isArray(value)) return value.map(redact);
      if (!value || typeof value !== 'object') return value;
      return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => {
        if (key === 'secret' && entry === true) return [[key, true]];
        if (/token|authorization|cookie|secret|password|api[-_]?key|headers?/i.test(key)) {
          if (entry !== '' && entry !== null && entry !== undefined) sensitiveCount += 1;
          return includeSecrets ? [[key, redact(entry)]] : [];
        }
        return [[key, redact(entry)]];
      }));
    };
    const exportedFiles = redact(files);
    const botConfig = files['bot-config.json'];
    if ((typeof botConfig === 'string' && botConfig.length > 0)
      || (botConfig && typeof botConfig === 'object' && Object.keys(botConfig).length > 0)) sensitiveCount += 1;
    exportedFiles['bot-config.json'] = {};
    const exportedProject = { format: 'arc-project', version: 1, project: { name: project.name, exportedAt: new Date().toISOString(), createdWithVersion: currentArcStudioVersion }, files: exportedFiles, ...(pluginRequirements.length ? { plugins: pluginRequirements } : {}), sensitiveData: includeSecrets ? undefined : { omittedFields: sensitiveCount } };
    if (separateGraphFiles) splitGraphFiles(exportedProject.files);
    assertProjectDataDepth(exportedProject);
    return includeMediaData ? withIntegrity(exportedProject) : exportedProject;
  }

  exportEncryptedProject(id, password, options = {}) {
    return encryptProjectBundle(this.exportProject(id, options), password);
  }

  async exportProjectArchive(id, { password = '', ...options } = {}) {
    const bundle = this.exportProject(id, { ...options, separateGraphFiles: !password });
    if (!password) return createArcArchive(bundle);
    const envelope = await encryptProjectBundle(bundle, password);
    return createArcArchive(envelope);
  }

  async exportProjectArchiveStream(id, { password = '', ...options } = {}) {
    const mediaStore = new ProjectMediaStore(this.directory(id));
    const mediaAssets = await mediaStore.listAsync();
    const bundle = this.exportProject(id, { ...options, includeMediaData: false, mediaAssets, separateGraphFiles: !password });
    const sourceFiles = new Map();
    for (const asset of bundle.files['media-assets.json']) {
      const name = `attachments/${asset.id}.bin`;
      sourceFiles.set(name, mediaStore.getArchiveSource(asset.id, asset.sha256));
      asset.data = `arc-attachment://${name}?mime=${encodeURIComponent(asset.contentType)}`;
    }
    return password
      ? createEncryptedArcProjectArchiveStream(bundle, sourceFiles, password)
      : createArcArchiveStream(bundle, sourceFiles);
  }

  decryptProjectBundle(envelope, password) {
    return decryptProjectBundle(envelope, password);
  }

  importProject(bundle, { trusted = false, allowOldVersion = false, ownerId = '', projectName } = {}) {
    if (!trusted) throw new Error('Confirm that you trust this project file before importing it.');
    if (!bundle || bundle.format !== 'arc-project' || bundle.version !== 1 || !bundle.files || typeof bundle.files !== 'object' || Array.isArray(bundle.files)) throw new TypeError('This is not a supported ARC project file.');
    const integrity = verifyIntegrity(bundle);
    if (!integrity.valid) {
      const error = new Error('The project file integrity check failed. This file may be corrupted or altered.');
      error.code = 'PROJECT_INTEGRITY_FAILED';
      throw error;
    }
    validateArcAttachments(bundle.files, Number.MAX_SAFE_INTEGER);
    const createdWithVersion = bundle.project?.createdWithVersion;
    const versionOrder = createdWithVersion ? compareArcStudioVersions(createdWithVersion, currentArcStudioVersion) : null;
    if (versionOrder === 1) {
      const error = new Error(`This project was created with ARC Studio ${createdWithVersion}. Update ARC Studio to ${createdWithVersion} or newer before importing it.`);
      error.code = 'PROJECT_REQUIRES_NEWER_ARC';
      error.projectVersion = createdWithVersion;
      throw error;
    }
    const age = projectVersionAge(createdWithVersion, currentArcStudioVersion);
    if (age.veryOld && !allowOldVersion) {
      const error = new Error(age.unknown
        ? 'This project has no recognized ARC Studio version. It may use an older project format.'
        : `This project was created with ARC Studio ${createdWithVersion}, at least ten releases ago. Its graphs or settings may behave differently.`);
      error.code = 'PROJECT_OLD_VERSION_CONFIRMATION_REQUIRED';
      error.projectVersion = createdWithVersion || null;
      error.currentVersion = currentArcStudioVersion;
      error.unknownProjectVersion = age.unknown;
      throw error;
    }
    if (this.maxProjects !== null && this.projects.length + this.projectImportReservations().size >= this.maxProjects) throw projectLimitError(this.maxProjects);
    const name = this.resolveImportProjectName(bundle, projectName);
    const project = { id: `project_${randomUUID()}`, name, createdAt: new Date().toISOString(), ...(ownerId ? { ownerId } : {}), importedAt: new Date().toISOString(), emptyStart: true, trusted: true, idleDisconnectMinutes: 15 };
    const destination = this.directory(project.id);
    fs.mkdirSync(destination, { recursive: true, mode: 0o700 });
    try {
      const hasSeparateGraphs = Object.keys(bundle.files).some((filename) => /^graphs\/[A-Za-z0-9_-]{1,160}\.arcgraph$/.test(filename));
      for (const filename of projectFiles) {
        if (filename === 'graphs.json' && hasSeparateGraphs) continue;
        if (!Object.prototype.hasOwnProperty.call(bundle.files, filename)) continue;
        if (filename === 'media-assets.json') continue;
        const content = JSON.stringify(bundle.files[filename], null, 2);
        fs.writeFileSync(path.join(destination, filename), content, { mode: 0o600 });
      }
      installGraphFiles(destination, bundle.files);
      new ProjectMediaStore(destination).importAssets(bundle.files['media-assets.json'] || []);
      this.projects.push(project);
      this.persist();
      return { ...project };
    } catch (error) {
      fs.rmSync(destination, { recursive: true, force: true });
      throw error;
    }
  }

  async importProjectFromArchive(bundle, mediaSources = new Map(), { trusted = false, allowOldVersion = false, ownerId = '', projectName, reservationId = '', signal } = {}) {
    if (!trusted) throw new Error('Confirm that you trust this project file before importing it.');
    if (!bundle || bundle.format !== 'arc-project' || bundle.version !== 1 || !bundle.files || typeof bundle.files !== 'object' || Array.isArray(bundle.files)) {
      throw new TypeError('This is not a supported ARC project file.');
    }
    const integrity = verifyIntegrity(bundle);
    if (!integrity.valid) {
      const error = new Error('The project file integrity check failed. This file may be corrupted or altered.');
      error.code = 'PROJECT_INTEGRITY_FAILED';
      throw error;
    }
    validateArcAttachments(bundle.files, Number.MAX_SAFE_INTEGER);
    const createdWithVersion = bundle.project?.createdWithVersion;
    const versionOrder = createdWithVersion ? compareArcStudioVersions(createdWithVersion, currentArcStudioVersion) : null;
    if (versionOrder === 1) {
      const error = new Error(`This project was created with ARC Studio ${createdWithVersion}. Update ARC Studio to ${createdWithVersion} or newer before importing it.`);
      error.code = 'PROJECT_REQUIRES_NEWER_ARC';
      error.projectVersion = createdWithVersion;
      throw error;
    }
    const age = projectVersionAge(createdWithVersion, currentArcStudioVersion);
    if (age.veryOld && !allowOldVersion) {
      const error = new Error(age.unknown
        ? 'This project has no recognized ARC Studio version. It may use an older project format.'
        : `This project was created with ARC Studio ${createdWithVersion}, at least ten releases ago. Its graphs or settings may behave differently.`);
      error.code = 'PROJECT_OLD_VERSION_CONFIRMATION_REQUIRED';
      error.projectVersion = createdWithVersion || null;
      error.currentVersion = currentArcStudioVersion;
      error.unknownProjectVersion = age.unknown;
      throw error;
    }
    const reservations = this.projectImportReservations();
    const hasReservation = Boolean(reservationId && reservations.has(reservationId));
    if (reservationId && !hasReservation) throw new Error('The project import reservation expired. Try importing the project again.');
    const otherReservations = reservations.size - (hasReservation ? 1 : 0);
    if (this.maxProjects !== null && this.projects.length + otherReservations >= this.maxProjects) throw projectLimitError(this.maxProjects);
    const name = this.resolveImportProjectName(bundle, hasReservation ? reservations.get(reservationId) : projectName, hasReservation ? reservationId : '');
    const project = { id: `project_${randomUUID()}`, name, createdAt: new Date().toISOString(), ...(ownerId ? { ownerId } : {}), importedAt: new Date().toISOString(), emptyStart: true, trusted: true, idleDisconnectMinutes: 15 };
    const destination = this.directory(project.id);
    fs.mkdirSync(destination, { recursive: true, mode: 0o700 });
    try {
      const hasSeparateGraphs = Object.keys(bundle.files).some((filename) => /^graphs\/[A-Za-z0-9_-]{1,160}\.arcgraph$/.test(filename));
      for (const filename of projectFiles) {
        if (signal?.aborted) throw signal.reason || new Error('Project import cancelled.');
        if (filename === 'graphs.json' && hasSeparateGraphs) continue;
        if (!Object.prototype.hasOwnProperty.call(bundle.files, filename) || filename === 'media-assets.json') continue;
        const content = JSON.stringify(bundle.files[filename], null, 2);
        fs.writeFileSync(path.join(destination, filename), content, { mode: 0o600 });
      }
      installGraphFiles(destination, bundle.files);
      await new ProjectMediaStore(destination).importArchiveAssets(bundle.files['media-assets.json'] || [], mediaSources, { signal });
      if (signal?.aborted) throw signal.reason || new Error('Project import cancelled.');
      this.projects.push(project);
      try { this.persist(); }
      catch (error) {
        this.projects = this.projects.filter((item) => item.id !== project.id);
        throw error;
      }
      return { ...project };
    } catch (error) {
      fs.rmSync(destination, { recursive: true, force: true });
      throw error;
    }
  }

  activate(id, { persist = true } = {}) {
    const project = this.projects.find((item) => item.id === id);
    if (!project) throw new Error('That project no longer exists.');
    if (persist) this.activeProjectId = id;
    fs.mkdirSync(this.directory(id), { recursive: true, mode: 0o700 });
    if (persist) this.persist();
    return { ...project };
  }

  delete(id, confirmationName) {
    const project = this.projects.find((item) => item.id === id);
    if (!project) throw new Error('That project no longer exists.');
    if (this.projects.length <= 1) throw new Error('Keep at least one project in this workspace.');
    if (String(confirmationName || '').trim() !== project.name) throw new Error('Enter the project name exactly to confirm deletion.');
    if (this.activeProjectId === id) throw new Error('Open another project before deleting this one.');
    fs.rmSync(this.directory(id), { recursive: true, force: true });
    this.projects = this.projects.filter((item) => item.id !== id);
    this.persist();
    return { ...project };
  }
}
