const selectTypes = new Set(['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select']);
const isLinkButton = (component) => component?.style === 'link' || component?.style === 5;
const isLinkMenuAction = (item) => item?.style === 'link' || item?.style === 3;
const controlLabel = (label, fallback) => String(label || '').trim() ? `${fallback} "${String(label).trim()}"` : fallback;
//
export function findWebhookUnsupportedControls({ components = [], componentsV2Layout = [], componentsV2Enabled = false } = {}) {
  const unsupported = [];
  const inspectControl = (component, location) => {
    if (!component || typeof component !== 'object') return;
    if (component.type === 'button') {
      if (!isLinkButton(component)) unsupported.push(controlLabel(component.label, 'Button'));
      return;
    }
    if (selectTypes.has(component.type)) {
      unsupported.push(controlLabel(component.placeholder, 'Select menu'));
      return;
    }
    if (component.type === 'overflow_menu') {
      for (const group of Array.isArray(component.groups) ? component.groups : []) {
        for (const item of Array.isArray(group?.components) ? group.components : []) {
          if (!isLinkMenuAction(item)) unsupported.push(controlLabel(item?.label, `${location} action`));
        }
      }
    }
  };
  const visitV2 = (items) => {
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'action_row') {
        for (const control of Array.isArray(item.components) ? item.components : []) inspectControl(control, 'Overflow menu');
      } else if (item.type === 'container') {
        visitV2(item.children);
      } else if (item.type === 'collapsible') {
        for (const entry of Array.isArray(item.items) ? item.items : []) visitV2(entry?.components);
      } else if (item.type === 'section') {
        inspectControl(item.accessory, 'Overflow menu');
      }
    }
  };

  if (componentsV2Enabled) {
    visitV2(componentsV2Layout);
  } else {
    for (const row of Array.isArray(components) ? components : []) {
      for (const control of Array.isArray(row?.components) ? row.components : []) {
        if (control?.type === 'overflow_menu') {
          unsupported.push('Overflow menus require a Components V2 message');
        } else {
          inspectControl(control, 'Overflow menu');
        }
      }
    }
  }

  return [...new Set(unsupported)];
}
