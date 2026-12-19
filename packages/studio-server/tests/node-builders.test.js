import assert from 'node:assert/strict';
import test from 'node:test';
import { GraphRunner } from '../src/engine/GraphRunner.js';
import { buildDiscordComponents, buildDiscordComponentsV2, buildDiscordModal, validateDiscordComponentsV2, validateDiscordModalPayload } from '../src/engine/nodes/runtime/builders.js';
//
test('disabled graphs return without running nodes', async () => {
  let ran = false;
  const result = await GraphRunner.execute({
    id: 'disabled-graph',
    enabled: false,
    nodes: [{ id: 'log', type: 'action_console_log', data: { message: 'should not run' } }],
    connections: []
  }, 'MESSAGE_CREATE', {}, { log: () => { ran = true; } });

  assert.equal(result.disabled, true);
  assert.deepEqual(result.executedNodeIds, []);
  assert.equal(ran, false);
});

test('component builder limits rows and components and renders button and select values', () => {
  const rows = [
    {
      components: [
        { style: 'primary', label: '{{button}}', customId: 'button-id', emoji: '<a:party:12345678901234567>' },
        ...Array.from({ length: 4 }, (_, index) => ({ style: 'danger', label: `extra-${index}`, customId: `extra-${index}` }))
      ]
    },
    { components: [{ type: 'string_select', customId: '{{select_id}}', placeholder: '{{placeholder}}', options: [{ label: '{{option}}', value: 'selected' }] }] },
    ...Array.from({ length: 3 }, () => ({ components: [{ style: 'link', label: 'Docs', url: 'https://example.test' }] }))
  ];

  const result = buildDiscordComponents(rows, (value) => value.replace('{{button}}', 'Open').replace('{{select_id}}', 'choice').replace('{{placeholder}}', 'Pick one').replace('{{option}}', 'First'));

  assert.equal(result.length, 5);
  assert.equal(result[0].components.length, 5);
  assert.deepEqual(result[0].components[0], {
    type: 2,
    style: 1,
    label: 'Open',
    emoji: { name: 'party', id: '12345678901234567', animated: true },
    custom_id: 'button-id',
    disabled: false
  });
  assert.deepEqual(result[1].components[0], {
    type: 3,
    custom_id: 'choice',
    placeholder: 'Pick one',
    min_values: 0,
    max_values: 1,
    options: [{ label: 'First', value: 'selected' }]
  });
  assert.deepEqual(result[4].components[0], {
    type: 2,
    style: 5,
    label: 'Docs',
    url: 'https://example.test',
    disabled: false
  });
  assert.deepEqual(buildDiscordComponents([{ components: [] }]), []);
});

test('Components V2 containers omit accent color when none is configured', () => {
  const built = buildDiscordComponentsV2([{
    id: 'container',
    type: 'container',
    accentColor: '',
    children: [{ id: 'text', type: 'text_display', content: 'Hello' }]
  }]);

  assert.deepEqual(built.components, [{
    type: 17,
    components: [{ type: 10, content: 'Hello' }]
  }]);
});

test('Components V2 builder serializes collapsibles, overflow menus, and thumbnail sizes', () => {
  const built = buildDiscordComponentsV2([
    {
      id: 'section',
      type: 'section',
      texts: ['Details'],
      accessory: {
        type: 'thumbnail',
        url: 'https://example.test/thumbnail.png',
        size: 4
      }
    },
    {
      id: 'collapsible',
      type: 'collapsible',
      items: [{
        label: 'More details',
        description: 'Optional content',
        expanded: false,
        components: [{ type: 'text_display', content: 'Hidden text' }]
      }]
    },
    {
      id: 'row',
      type: 'action_row',
      components: [
        { type: 'button', label: 'Confirm', style: 'primary', customId: 'confirm' },
        {
          type: 'overflow_menu',
          groups: [{
            label: 'Actions',
            components: [
              { type: 'menu_action_item', label: 'Open', style: 'default', customId: 'open' },
              { type: 'menu_action_item', label: 'Docs', style: 'link', url: 'https://example.test/docs', description: 'd'.repeat(100) }
            ]
          }]
        }
      ]
    }
  ]);

  assert.deepEqual(built.components[0].accessory, {
    type: 11,
    media: { url: 'https://example.test/thumbnail.png' },
    size: 4
  });
  assert.deepEqual(built.components[1], {
    type: 24,
    items: [{
      label: 'More details',
      description: 'Optional content',
      expanded: false,
      components: [{ type: 10, content: 'Hidden text' }]
    }]
  });
  assert.deepEqual(built.components[2].components[0], {
    type: 2,
    style: 1,
    label: 'Confirm',
    custom_id: 'confirm',
    disabled: false
  });
  assert.deepEqual(built.components[2].components[1], {
    type: 25,
    groups: [{
      label: 'Actions',
      components: [
        { type: 26, style: 1, label: 'Open', custom_id: 'open', disabled: false },
        { type: 26, style: 3, label: 'Docs', description: 'd'.repeat(100), url: 'https://example.test/docs' }
      ]
    }]
  });
  assert.deepEqual(validateDiscordComponentsV2(built), []);
});

test('Components V2 allows overflow menus and select menus in rows inside containers and collapsibles', () => {
  const actionRows = (prefix) => [
    {
      type: 'action_row',
      components: [
        { type: 'button', label: 'Confirm', style: 'primary', customId: `${prefix}_confirm` },
        {
          type: 'overflow_menu',
          groups: [{ components: [{ type: 'menu_action_item', label: 'Open', style: 'default', customId: `${prefix}_open` }] }]
        }
      ]
    },
    {
      type: 'action_row',
      components: [{ type: 'string_select', customId: `${prefix}_choice`, options: [{ label: 'One', value: 'one' }] }]
    }
  ];
  const layout = [
    { type: 'container', children: actionRows('container') },
    {
      type: 'collapsible',
      items: [{ label: 'Details', components: actionRows('collapsible') }]
    }
  ];

  assert.deepEqual(validateDiscordComponentsV2(buildDiscordComponentsV2(layout)), []);
});

test('Components V2 validation rejects illegal collapsible children and invalid overflow menu structure', () => {
  const errors = validateDiscordComponentsV2([
    {
      type: 24,
      items: [{ label: 'Nested', components: [{ type: 24, items: [] }] }]
    },
    {
      type: 1,
      components: [{
        type: 25,
        groups: [{
          components: [{ type: 26, style: 3, label: 'Broken link', url: 'javascript:alert(1)' }]
        }]
      }]
    }
  ]);
  assert.ok(errors.some((error) => error.includes('not allowed in this component position')));
  assert.ok(errors.some((error) => error.includes('HTTP or HTTPS URL')));
});

test('Components V2 validation enforces menu action description and custom ID limits', () => {
  const component = (description, customId = 'menu_action') => ({
    type: 1,
    components: [{
      type: 25,
      groups: [{ components: [{ type: 26, style: 1, label: 'Action', description, custom_id: customId }] }]
    }]
  });
  const longIdErrors = validateDiscordComponentsV2([component('', 'x'.repeat(101))]);
  const longDescriptionErrors = validateDiscordComponentsV2([component('d'.repeat(101))]);
  assert.ok(longIdErrors.some((error) => error.includes('custom ID exceeds 100 characters')));
  assert.ok(longDescriptionErrors.some((error) => error.includes('description exceeds 100 characters')));
  assert.deepEqual(validateDiscordComponentsV2([component('d'.repeat(100))]), []);
});

test('Components V2 counts menu action items toward the 40 component limit', () => {
  const menu = {
    type: 'action_row',
    components: [{
      type: 'overflow_menu',
      groups: [{
        components: Array.from({ length: 8 }, (_, index) => ({
          type: 'menu_action_item',
          label: `Action ${index + 1}`,
          customId: `action_${index + 1}`
        }))
      }]
    }]
  };
  const exactLimit = [
    ...Array.from({ length: 30 }, () => ({ type: 'separator' })),
    menu
  ];
  assert.deepEqual(validateDiscordComponentsV2(buildDiscordComponentsV2(exactLimit)), []);
  assert.ok(validateDiscordComponentsV2(buildDiscordComponentsV2([...exactLimit, { type: 'separator' }])).some((error) => error.includes('at most 40 components')));
});

test('GraphRunner does not add a default color to either embed builder format', async () => {
  const calls = [];
  const run = async (id, data) => GraphRunner.execute({
    id,
    nodes: [
      { id: 'event', type: 'event_message_create' },
      { id: 'embed', type: 'build_embed', data },
      { id: 'send', type: 'action_send_message', data: { channel_id: 'channel-1' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'send', targetPinId: 'exec' },
      { sourceNodeId: 'embed', sourcePinId: 'embed', targetNodeId: 'send', targetPinId: 'embed' }
    ]
  }, 'MESSAGE_CREATE', {}, {
    mock: true,
    rest: { createMessage: async (...args) => calls.push(args) },
    log: () => {}
  });

  const blockResult = await run('embed-block-format', { blocks: [{ id: 'title', type: 'title', value: 'Blocks' }] });
  const legacyResult = await run('embed-legacy-format', { title: 'Legacy' });

  assert.equal(blockResult.error, null);
  assert.equal(legacyResult.error, null);
  assert.deepEqual(calls, [
    ['channel-1', { embeds: [{ title: 'Blocks' }] }],
    ['channel-1', { embeds: [{ title: 'Legacy' }] }]
  ]);
});

test('modal builder renders and validates text, select, and file upload fields', () => {
  const modal = buildDiscordModal({
    customId: '{{id}}',
    title: '{{title}}',
    components: [
      { type: 'text', customId: 'message', label: 'Message', value: '{{default}}', maxLength: 100 },
      { type: 'string_select', customId: 'choice', label: 'Choice', options: [{ label: 'One', value: 'one' }, { label: 'Two', value: 'two' }], minValues: 0, maxValues: 2, required: false },
      { type: 'file_upload', customId: 'attachment', label: 'Attachment', fileTypes: ['.pdf', 'image'], maxValues: 2 }
    ]
  }, (value) => value.replace('{{id}}', 'feedback').replace('{{title}}', 'Feedback').replace('{{default}}', 'Hello'));

  assert.deepEqual(modal, {
    custom_id: 'feedback',
    title: 'Feedback',
    components: [
      { type: 18, label: 'Message', component: { type: 4, custom_id: 'message', style: 1, min_length: 0, max_length: 100, required: true, value: 'Hello' } },
      { type: 18, label: 'Choice', component: { type: 3, custom_id: 'choice', options: [{ label: 'One', value: 'one' }, { label: 'Two', value: 'two' }], min_values: 0, max_values: 2, required: false } },
      { type: 18, label: 'Attachment', component: { type: 19, custom_id: 'attachment', min_values: 1, max_values: 2, required: true, file_types: ['.pdf', 'image'] } }
    ]
  });
});

test('modal builder preserves Unicode emoji in modal titles', () => {
  const modal = buildDiscordModal({
    customId: 'emoji-title-modal',
    title: '✨ Tell us more',
    components: [{ type: 'text', customId: 'details', label: 'Details' }]
  });

  assert.equal(modal.title, '✨ Tell us more');
  assert.deepEqual(validateDiscordModalPayload(modal), []);
});

test('modal builder serializes and validates the modal-only Color Picker', () => {
  const modal = buildDiscordModal({
    customId: 'color-modal',
    title: 'Choose a color',
    components: [{
      type: 'color_picker',
      customId: 'accent',
      label: 'Accent',
      description: 'Pick a color',
      defaultColor: '#12aBef',
      required: false
    }]
  });
  assert.deepEqual(modal.components[0], {
    type: 18,
    label: 'Accent',
    description: 'Pick a color',
    component: { type: 28, custom_id: 'accent', required: false, default: 0x12abef }
  });
  assert.deepEqual(validateDiscordModalPayload(modal), []);
  assert.throws(() => buildDiscordModal({
    customId: 'color-modal',
    title: 'Choose a color',
    components: [{ type: 'color_picker', customId: 'accent', label: 'Accent', defaultColor: '#123' }]
  }), /six-digit RGB color/);
  assert.ok(validateDiscordModalPayload({
    custom_id: 'color-modal',
    title: 'Choose a color',
    components: [{ type: 18, label: 'Accent', component: { type: 28, custom_id: 'accent', default: 0x1000000 } }]
  }).some((error) => error.includes('RGB integer')));
});

test('button click event handles overflow menu action item interactions', async () => {
  const steps = [];
  const result = await GraphRunner.execute({
    id: 'overflow-action-event',
    nodes: [{ id: 'event', type: 'event_button_click' }],
    connections: []
  }, 'INTERACTION_CREATE', {
    type: 3,
    data: { component_type: 26, custom_id: 'overflow_action' }
  }, { debug: true, onDebugStep: (step) => steps.push(step) });

  assert.equal(result.error, null);
  assert.equal(steps.length, 1);
});

test('modal field lookup preserves numeric Color Picker submission values', async () => {
  const logs = [];
  const result = await GraphRunner.execute({
    id: 'color-picker-submit',
    nodes: [
      { id: 'event', type: 'event_modal_submit' },
      { id: 'value', type: 'data_get_modal_value', data: { custom_id: 'accent' } },
      { id: 'log', type: 'action_console_log', data: { message: '' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'log', targetPinId: 'exec' },
      { sourceNodeId: 'event', sourcePinId: 'submitted_values', targetNodeId: 'value', targetPinId: 'submitted_values' },
      { sourceNodeId: 'value', sourcePinId: 'value', targetNodeId: 'log', targetPinId: 'message' }
    ]
  }, 'INTERACTION_CREATE', {
    type: 5,
    data: { components: [{ type: 18, component: { type: 28, custom_id: 'accent', value: 0x12abef } }] }
  }, { log: (message) => logs.push(message) });

  assert.equal(result.error, null);
  assert.ok(logs.some((message) => message.includes(String(0x12abef))));
});

test('modal builder rejects invalid IDs, duplicate fields, invalid option values, and invalid file filters', () => {
  assert.throws(() => buildDiscordModal({ customId: '', title: 'Title', components: [{ customId: 'field', label: 'Field' }] }), /custom ID/);
  assert.throws(() => buildDiscordModal({ customId: 'modal', title: 'Title', components: [
    { customId: 'same', label: 'First' },
    { customId: 'same', label: 'Second' }
  ] }), /unique custom ID/);
  assert.throws(() => buildDiscordModal({ customId: 'modal', title: 'Title', components: [
    { type: 'string_select', customId: 'choice', label: 'Choice', options: [{ label: 'One', value: 'same' }, { label: 'Two', value: 'same' }] }
  ] }), /unique, non-empty/);
  assert.throws(() => buildDiscordModal({ customId: 'modal', title: 'Title', components: [
    { type: 'file_upload', customId: 'file', label: 'File', fileTypes: ['../secret'] }
  ] }), /File type filters/);
});

test('GraphRunner sends modal builder output as the initial interaction response', async () => {
  const responses = [];
  const graph = {
    id: 'builder-modal',
    nodes: [
      { id: 'event', type: 'event_message_create' },
      { id: 'builder', type: 'build_modal', data: { modal: { customId: 'feedback', title: 'Feedback', components: [{ type: 'text', customId: 'message', label: 'Message' }] } } },
      { id: 'show', type: 'action_show_modal', data: { interaction_id: 'interaction', interaction_token: 'token' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'show', targetPinId: 'exec' },
      { sourceNodeId: 'builder', sourcePinId: 'modal', targetNodeId: 'show', targetPinId: 'modal' }
    ]
  };

  const result = await GraphRunner.execute(graph, 'MESSAGE_CREATE', {}, {
    mock: true,
    rest: { createInteractionResponse: async (...args) => responses.push(args) },
    log: () => {}
  });

  assert.equal(result.error, null);
  assert.deepEqual(responses[0], ['interaction', 'token', {
    type: 9,
    data: {
      custom_id: 'feedback',
      title: 'Feedback',
      components: [{
        type: 18,
        label: 'Message',
        component: { type: 4, custom_id: 'message', style: 1, min_length: 0, max_length: 4000, required: true }
      }]
    }
  }]);
});

test('GraphRunner modifies a Components V2 container property before editing the message', async () => {
  const calls = [];
  const graph = {
    id: 'modify-components-v2',
    nodes: [
      { id: 'event', type: 'event_message_create' },
      { id: 'builder', type: 'build_components', data: { componentsV2: [{ id: 'container_a', type: 'container', spoiler: false, children: [{ id: 'text_a', type: 'text_display', content: 'Hidden text' }] }] } },
      { id: 'spoiler', type: 'value_boolean', data: { value: true } },
      { id: 'modify', type: 'modify_components_v2', data: { target_id: 'container_a', property: 'spoiler', value: false } },
      { id: 'edit', type: 'action_edit_message', data: { channel_id: 'channel-1', message_id: 'message-1' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'edit', targetPinId: 'exec' },
      { sourceNodeId: 'builder', sourcePinId: 'components', targetNodeId: 'modify', targetPinId: 'components' },
      { sourceNodeId: 'spoiler', sourcePinId: 'value', targetNodeId: 'modify', targetPinId: 'value' },
      { sourceNodeId: 'modify', sourcePinId: 'components', targetNodeId: 'edit', targetPinId: 'components' }
    ]
  };

  const result = await GraphRunner.execute(graph, 'MESSAGE_CREATE', {}, {
    mock: true,
    rest: { editMessage: async (...args) => { calls.push(args); return { id: 'message-1' }; } },
    log: () => {}
  });

  assert.equal(result.error, null);
  assert.deepEqual(calls, [['channel-1', 'message-1', {
    flags: 32768,
    content: null,
    embeds: [],
    components: [{ type: 17, components: [{ type: 10, content: 'Hidden text' }], spoiler: true }]
  }]]);
});

test('GraphRunner ignores unconnected fallback content when a Components V2 wire is connected', async () => {
  const calls = [];
  const graph = {
    id: 'ignore-fallback-components-v2-content',
    nodes: [
      { id: 'event', type: 'event_message_create' },
      { id: 'builder', type: 'build_components', data: { componentsV2: [{ id: 'text_a', type: 'text_display', content: 'Hello' }] } },
      { id: 'edit', type: 'action_edit_message', data: { channel_id: 'channel-1', message_id: 'message-1', content: 'Ignored fallback content' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'edit', targetPinId: 'exec' },
      { sourceNodeId: 'builder', sourcePinId: 'components', targetNodeId: 'edit', targetPinId: 'components' }
    ]
  };

  const result = await GraphRunner.execute(graph, 'MESSAGE_CREATE', {}, {
    mock: true,
    rest: { editMessage: async (...args) => { calls.push(args); return { id: 'message-1' }; } },
    log: () => {}
  });

  assert.equal(result.error, null);
  assert.deepEqual(calls, [['channel-1', 'message-1', {
    flags: 32768,
    content: null,
    embeds: [],
    components: [{ type: 10, content: 'Hello' }]
  }]]);
});

test('GraphRunner rejects a connected content wire alongside a Components V2 layout', async () => {
  const calls = [];
  const graph = {
    id: 'reject-connected-components-v2-content',
    nodes: [
      { id: 'event', type: 'event_message_create' },
      { id: 'builder', type: 'build_components', data: { componentsV2: [{ id: 'text_a', type: 'text_display', content: 'Hello' }] } },
      { id: 'content', type: 'value_text', data: { value: 'Connected content' } },
      { id: 'edit', type: 'action_edit_message', data: { channel_id: 'channel-1', message_id: 'message-1' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'edit', targetPinId: 'exec' },
      { sourceNodeId: 'builder', sourcePinId: 'components', targetNodeId: 'edit', targetPinId: 'components' },
      { sourceNodeId: 'content', sourcePinId: 'value', targetNodeId: 'edit', targetPinId: 'content' }
    ]
  };

  const result = await GraphRunner.execute(graph, 'MESSAGE_CREATE', {}, {
    mock: true,
    rest: { editMessage: async (...args) => { calls.push(args); return { id: 'message-1' }; } },
    log: () => {}
  });

  assert.match(result.error, /Components V2 cannot be combined with message content or an embed/);
  assert.deepEqual(calls, []);
});

test('validateDiscordComponentsV2 rejects more than 10 attachments across file and media gallery blocks', () => {
  const components = {
    format: 'arc-components-v2',
    components: [
      ...Array.from({ length: 11 }, (_, i) => ({ type: 13, file: { url: `attachment://file_${i}.png` } }))
    ]
  };
  const errors = validateDiscordComponentsV2(components);
  assert.ok(errors.some((err) => err.includes('at most 10 file attachments')));
});

test('GraphRunner edit message clears attachments when files pin is connected to empty array', async () => {
  const calls = [];
  const graph = {
    id: 'edit-message-clear-files',
    nodes: [
      { id: 'event', type: 'event_message_create' },
      { id: 'files', type: 'value_array', data: { items: [] } },
      { id: 'edit', type: 'action_edit_message', data: { channel_id: 'channel-1', message_id: 'message-1', content: 'Updated' } }
    ],
    connections: [
      { sourceNodeId: 'event', sourcePinId: 'exec', targetNodeId: 'edit', targetPinId: 'exec' },
      { sourceNodeId: 'files', sourcePinId: 'array', targetNodeId: 'edit', targetPinId: 'files' }
    ]
  };

  await GraphRunner.execute(graph, 'MESSAGE_CREATE', {}, {
    mock: true,
    rest: { editMessage: async (...args) => { calls.push(args); return { id: 'message-1' }; } },
    log: () => {}
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][2], { content: 'Updated', attachments: [] });
});
