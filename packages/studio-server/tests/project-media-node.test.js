import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GraphRunner } from '../src/engine/GraphRunner.js';
import { ProjectMediaStore } from '../src/engine/ProjectMediaStore.js';
import { executeProjectMediaNode } from '../src/engine/nodes/runtime/project_media.js';
//
function createMediaProject(t, bytes = Buffer.from([0, 1, 2, 255])) {
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arc-project-media-node-'));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));
  const store = new ProjectMediaStore(projectDir);
  const asset = store.add({ filename: 'sample.bin', contentType: 'application/octet-stream', bytes });
  return { projectDir, asset, projectMediaById: new Map(store.list().map((item) => [item.id, item])) };
}

async function runMediaNode({ projectDir, projectMediaById, assetId, format = 'base64' }) {
  const outputs = new Map();
  const logs = [];
  const handled = await executeProjectMediaNode({ type: 'action_media_to_base64', data: { asset_id: assetId, format } }, {
    resolveInput: (pinId, fallback) => pinId === 'asset_id' ? assetId : format ?? fallback,
    setOutput: (pinId, value) => outputs.set(pinId, value),
    context: { projectDir, projectMediaById },
    log: (message) => logs.push(message)
  });
  return { handled, outputs, logs };
}

test('media reference conversion returns Base64 or a data URL from the active project', async (t) => {
  const bytes = Buffer.from([0, 1, 2, 255]);
  const project = createMediaProject(t, bytes);

  const base64 = await runMediaNode({ ...project, assetId: project.asset.id });
  assert.equal(base64.handled, true);
  assert.equal(base64.outputs.get('data'), bytes.toString('base64'));
  assert.equal(base64.outputs.get('filename'), 'sample.bin');
  assert.equal(base64.outputs.get('content_type'), 'application/octet-stream');
  assert.equal(base64.outputs.get('byte_size'), bytes.length);
  assert.equal(base64.outputs.get('success'), true);
  assert.equal(base64.outputs.get('error'), '');
  assert.ok(base64.logs.every((message) => !message.includes(bytes.toString('base64'))));

  const dataUrl = await runMediaNode({ ...project, assetId: project.asset.id, format: 'data_url' });
  assert.equal(dataUrl.outputs.get('data'), `data:application/octet-stream;base64,${bytes.toString('base64')}`);
  assert.equal(dataUrl.outputs.get('success'), true);
});

test('media conversion rejects missing or corrupted project assets with clear outputs', async (t) => {
  const project = createMediaProject(t);

  const missing = await runMediaNode({
    projectDir: project.projectDir,
    projectMediaById: new Map(),
    assetId: project.asset.id
  });
  assert.equal(missing.outputs.get('success'), false);
  assert.equal(missing.outputs.get('data'), '');
  assert.match(missing.outputs.get('error'), /not found in the active project/i);

  fs.writeFileSync(path.join(project.projectDir, 'media', `${project.asset.id}.bin`), Buffer.from('tampered'));
  const corrupted = await runMediaNode({ ...project, assetId: project.asset.id });
  assert.equal(corrupted.outputs.get('success'), false);
  assert.equal(corrupted.outputs.get('data'), '');
  assert.match(corrupted.outputs.get('error'), /integrity check/i);
});

test('GraphRunner resolves project media IDs and redacts converted content from debug traces', async (t) => {
  const bytes = Buffer.from('private media bytes');
  const project = createMediaProject(t, bytes);
  const result = await GraphRunner.execute({
    id: 'media-reference-run',
    nodes: [
      { id: 'event', type: 'event_message_create' },
      { id: 'media', type: 'data_project_media', data: { asset_id: project.asset.id } },
      { id: 'convert', type: 'action_media_to_base64', data: { format: 'base64' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'convert', targetPinId: 'exec' },
      { sourceNodeId: 'media', sourcePinId: 'asset_id', targetNodeId: 'convert', targetPinId: 'asset_id' }
    ]
  }, 'MESSAGE_CREATE', {}, { projectDir: project.projectDir, debug: true, log: () => {} });

  assert.equal(result.error, null);
  const step = result.debugSteps.find((item) => item.nodeId === 'convert');
  assert.equal(step.inputs.find((item) => item.pinId === 'asset_id').value, project.asset.id);
  assert.equal(step.outputs.find((item) => item.pinId === 'filename').value, 'sample.bin');
  assert.equal(step.outputs.find((item) => item.pinId === 'success').value, true);
  assert.equal(step.outputs.find((item) => item.pinId === 'data').value, '[redacted]');
  assert.equal(JSON.stringify(result.debugSteps).includes(bytes.toString('base64')), false);
});

test('GraphRunner reports a malformed project media catalog explicitly', async (t) => {
  const project = createMediaProject(t);
  fs.writeFileSync(path.join(project.projectDir, 'media-assets.json'), '{');

  const result = await GraphRunner.execute({
    id: 'invalid-media-catalog-run',
    nodes: [
      { id: 'event', type: 'event_message_create' },
      { id: 'media', type: 'data_project_media', data: { asset_id: project.asset.id } },
      { id: 'convert', type: 'action_media_to_base64', data: { format: 'base64' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'convert', targetPinId: 'exec' },
      { sourceNodeId: 'media', sourcePinId: 'asset_id', targetNodeId: 'convert', targetPinId: 'asset_id' }
    ]
  }, 'MESSAGE_CREATE', {}, { projectDir: project.projectDir, debug: true, log: () => {} });

  assert.equal(result.error, null);
  const step = result.debugSteps.find((item) => item.nodeId === 'convert');
  assert.equal(step.outputs.find((item) => item.pinId === 'success').value, false);
  assert.equal(step.outputs.find((item) => item.pinId === 'error').value, 'The project media catalog could not be read.');
});
