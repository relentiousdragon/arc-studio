import assert from 'node:assert/strict';
import test from 'node:test';
import { findWebhookUnsupportedControls } from '../src/core/webhookComponentRules.js';
//
test('webhooks allow link buttons and link-only overflow menus in Components V2', () => {
  const unsupported = findWebhookUnsupportedControls({
    componentsV2Enabled: true,
    componentsV2Layout: [{
      type: 'container',
      children: [{
        type: 'action_row',
        components: [
          { type: 'button', style: 'link', label: 'Docs', url: 'https://example.test' },
          {
            type: 'overflow_menu',
            groups: [{ components: [{ type: 'menu_action_item', style: 'link', label: 'Guide', url: 'https://example.test/guide' }] }]
          }
        ]
      }]
    }]
  });

  assert.deepEqual(unsupported, []);
});

test('webhooks reject bot-interactive controls nested in containers and collapsibles', () => {
  const unsupported = findWebhookUnsupportedControls({
    componentsV2Enabled: true,
    componentsV2Layout: [{
      type: 'collapsible',
      items: [{
        label: 'Actions',
        components: [{
          type: 'container',
          children: [{
            type: 'action_row',
            components: [
              { type: 'button', style: 'primary', label: 'Confirm', customId: 'confirm' },
              { type: 'string_select', placeholder: 'Choose', customId: 'choice' },
              {
                type: 'overflow_menu',
                groups: [{ components: [{ type: 'menu_action_item', style: 'danger', label: 'Delete', customId: 'delete' }] }]
              }
            ]
          }]
        }]
      }]
    }]
  });

  assert.deepEqual(unsupported, ['Button "Confirm"', 'Select menu "Choose"', 'Overflow menu action "Delete"']);
});

test('webhooks reject legacy custom ID controls but allow link buttons', () => {
  const unsupported = findWebhookUnsupportedControls({
    components: [{
      components: [
        { type: 'button', style: 'link', label: 'Docs', url: 'https://example.test' },
        { type: 'button', style: 'primary', label: 'Confirm', customId: 'confirm' },
        { type: 'user_select', customId: 'user' }
      ]
    }]
  });

  assert.deepEqual(unsupported, ['Button "Confirm"', 'Select menu']);
});
