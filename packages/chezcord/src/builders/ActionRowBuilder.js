import { ComponentTypes, ButtonStyles, MenuActionItemStyles } from '../constants.js';
//
export function parseEmoji(emoji) {
  if (!emoji) return undefined;
  if (typeof emoji === 'object') {
    if (emoji.id !== undefined || emoji.name !== undefined) {
      const name = emoji.name || '';
      const id = emoji.id ? String(emoji.id) : '';
      if (!id) return name ? { name } : undefined;
      return { id, name, ...(emoji.animated ? { animated: true } : {}) };
    }
    return undefined;
  }
  const str = String(emoji).trim();
  if (!str) return undefined;
  const match = /^<(a?):([a-zA-Z0-9_~]+):([0-9]+)>$/.exec(str);
  if (match) {
    return {
      name: match[2],
      id: match[3],
      ...(match[1] === 'a' ? { animated: true } : {})
    };
  }
  const unbracketed = /^(?:(a):)?([a-zA-Z0-9_~]+):([0-9]+)$/.exec(str);
  if (unbracketed) {
    return {
      name: unbracketed[2],
      id: unbracketed[3],
      ...(unbracketed[1] === 'a' ? { animated: true } : {})
    };
  }
  return { name: str };
}

export class ButtonBuilder {
  constructor(data = {}) {
    this.data = {
      type: ComponentTypes.BUTTON,
      style: data.style ?? ButtonStyles.PRIMARY,
      label: data.label ?? undefined,
      custom_id: data.custom_id ?? undefined,
      url: data.url ?? undefined,
      disabled: data.disabled ?? false,
      emoji: data.emoji ? parseEmoji(data.emoji) : undefined
    };
  }

  setCustomId(id) {
    this.data.custom_id = String(id).slice(0, 100);
    return this;
  }

  setLabel(label) {
    this.data.label = String(label).slice(0, 80);
    return this;
  }

  setStyle(style) {
    this.data.style = style;
    return this;
  }

  setURL(url) {
    this.data.url = url;
    this.data.style = ButtonStyles.LINK;
    return this;
  }

  setDisabled(disabled = true) {
    this.data.disabled = Boolean(disabled);
    return this;
  }

  setEmoji(emoji) {
    this.data.emoji = parseEmoji(emoji);
    return this;
  }

  toJSON() {
    return { ...this.data };
  }
}

export class SelectOptionBuilder {
  constructor(data = {}) {
    this.data = {
      label: String(data.label ?? '').slice(0, 100),
      value: String(data.value ?? '').slice(0, 100),
      ...(data.description ? { description: String(data.description).slice(0, 100) } : {}),
      ...(data.emoji ? { emoji: parseEmoji(data.emoji) } : {}),
      ...(data.default !== undefined ? { default: Boolean(data.default) } : {})
    };
  }

  setLabel(label) { this.data.label = String(label).slice(0, 100); return this; }
  setValue(value) { this.data.value = String(value).slice(0, 100); return this; }
  setDescription(description) { this.data.description = String(description).slice(0, 100); return this; }
  setEmoji(emoji) { this.data.emoji = parseEmoji(emoji); return this; }
  setDefault(value = true) { this.data.default = Boolean(value); return this; }
  toJSON() { return { ...this.data }; }
}

export class StringSelectMenuBuilder {
  constructor(data = {}) {
    this.data = {
      type: ComponentTypes.STRING_SELECT,
      custom_id: data.custom_id ?? undefined,
      placeholder: data.placeholder ?? undefined,
      min_values: data.min_values ?? 1,
      max_values: data.max_values ?? 1,
      options: (data.options || []).map((option) => option instanceof SelectOptionBuilder ? option : new SelectOptionBuilder(option))
    };
  }

  setCustomId(id) { this.data.custom_id = String(id).slice(0, 100); return this; }
  setPlaceholder(value) { this.data.placeholder = String(value).slice(0, 150); return this; }
  setMinValues(value) { this.data.min_values = Math.max(0, Math.min(25, Number(value) || 0)); return this; }
  setMaxValues(value) { this.data.max_values = Math.max(1, Math.min(25, Number(value) || 1)); return this; }
  addOptions(...options) { this.data.options.push(...options.flat().map((option) => option instanceof SelectOptionBuilder ? option : new SelectOptionBuilder(option))); return this; }
  toJSON() { return { ...this.data, options: this.data.options.map((option) => option.toJSON()) }; }
}

class EntitySelectMenuBuilder {
  constructor(type, data = {}) {
    this.data = {
      type,
      custom_id: data.custom_id ?? undefined,
      placeholder: data.placeholder ?? undefined,
      min_values: data.min_values ?? 1,
      max_values: data.max_values ?? 1,
      ...(type === ComponentTypes.CHANNEL_SELECT && data.channel_types ? { channel_types: [...data.channel_types] } : {})
    };
  }
  setCustomId(id) { this.data.custom_id = String(id).slice(0, 100); return this; }
  setPlaceholder(value) { this.data.placeholder = String(value).slice(0, 150); return this; }
  setMinValues(value) { this.data.min_values = Math.max(0, Math.min(25, Number(value) || 0)); return this; }
  setMaxValues(value) { this.data.max_values = Math.max(1, Math.min(25, Number(value) || 1)); return this; }
  toJSON() { return { ...this.data, ...(this.data.channel_types ? { channel_types: [...this.data.channel_types] } : {}) }; }
}

export class UserSelectMenuBuilder extends EntitySelectMenuBuilder {
  constructor(data = {}) { super(ComponentTypes.USER_SELECT, data); }
}
export class RoleSelectMenuBuilder extends EntitySelectMenuBuilder {
  constructor(data = {}) { super(ComponentTypes.ROLE_SELECT, data); }
}
export class MentionableSelectMenuBuilder extends EntitySelectMenuBuilder {
  constructor(data = {}) { super(ComponentTypes.MENTIONABLE_SELECT, data); }
}
export class ChannelSelectMenuBuilder extends EntitySelectMenuBuilder {
  constructor(data = {}) { super(ComponentTypes.CHANNEL_SELECT, data); }
  setChannelTypes(...types) { this.data.channel_types = types.flat(); return this; }
}

export class MenuActionItemBuilder {
  constructor(data = {}) {
    this.data = {
      type: ComponentTypes.MENU_ACTION_ITEM,
      style: data.style ?? MenuActionItemStyles.DEFAULT,
      label: String(data.label ?? '').slice(0, 80),
      ...(data.description ? { description: String(data.description).slice(0, 100) } : {}),
      ...(data.custom_id ? { custom_id: String(data.custom_id).slice(0, 100) } : {}),
      ...(data.url ? { url: String(data.url).slice(0, 512) } : {}),
      ...(data.emoji ? { emoji: parseEmoji(data.emoji) } : {}),
      ...(data.disabled !== undefined ? { disabled: Boolean(data.disabled) } : {})
    };
  }

  setLabel(label) { this.data.label = String(label).slice(0, 80); return this; }
  setDescription(description) { this.data.description = String(description).slice(0, 100); return this; }
  setCustomId(id) { this.data.custom_id = String(id).slice(0, 100); this.data.url = undefined; this.data.style = MenuActionItemStyles.DEFAULT; return this; }
  setURL(url) { this.data.url = String(url).slice(0, 512); this.data.custom_id = undefined; this.data.style = MenuActionItemStyles.LINK; return this; }
  setStyle(style) { this.data.style = style; return this; }
  setDisabled(disabled = true) { this.data.disabled = Boolean(disabled); return this; }
  setEmoji(emoji) { this.data.emoji = parseEmoji(emoji); return this; }

  toJSON() {
    const data = { ...this.data };
    if (![1, 2, 3].includes(data.style)) throw new RangeError('Menu action item style must be default, danger, or link.');
    if (!data.label?.trim()) throw new RangeError('Menu action item labels cannot be empty.');
    if (data.style === MenuActionItemStyles.LINK) {
      if (!data.url || !/^https?:\/\//i.test(data.url)) throw new RangeError('Link menu action items need an HTTP or HTTPS URL.');
      delete data.custom_id;
      delete data.disabled;
    } else {
      if (!data.custom_id?.trim()) throw new RangeError('Non-link menu action items need a custom ID.');
      delete data.url;
    }
    return data;
  }
}

export class OverflowMenuBuilder {
  constructor(data = {}) {
    this.groups = (data.groups || []).map((group) => ({
      ...(group.label ? { label: String(group.label).slice(0, 80) } : {}),
      components: [...(group.components || [])]
    }));
  }

  addGroup(...groups) {
    this.groups.push(...groups.flat().map((group) => ({
      ...(group.label ? { label: String(group.label).slice(0, 80) } : {}),
      components: [...(group.components || [])]
    })));
    return this;
  }

  toJSON() {
    if (this.groups.length < 1 || this.groups.length > 8) throw new RangeError('Overflow menus need 1 to 8 groups.');
    const groups = this.groups.map((group) => {
      const components = group.components.map((item) => item instanceof MenuActionItemBuilder ? item.toJSON() : new MenuActionItemBuilder(item).toJSON());
      if (!components.length) throw new RangeError('Overflow menu groups need at least one action item.');
      return { ...(group.label ? { label: String(group.label).slice(0, 80) } : {}), components };
    });
    const count = groups.reduce((total, group) => total + group.components.length, 0);
    if (count > 8) throw new RangeError('Overflow menus support at most 8 menu action items.');
    return { type: ComponentTypes.OVERFLOW_MENU, groups };
  }
}

export class CollapsibleItemBuilder {
  constructor(data = {}) {
    this.data = {
      label: String(data.label ?? '').slice(0, 100),
      ...(data.description ? { description: String(data.description).slice(0, 100) } : {}),
      ...(typeof data.expanded === 'boolean' ? { expanded: data.expanded } : {}),
      components: [...(data.components || [])]
    };
  }

  setLabel(label) { this.data.label = String(label).slice(0, 100); return this; }
  setDescription(description) { this.data.description = String(description).slice(0, 100); return this; }
  setExpanded(expanded = true) { this.data.expanded = Boolean(expanded); return this; }
  addComponents(...components) { this.data.components.push(...components.flat()); return this; }

  toJSON() {
    const components = this.data.components.map((component) => typeof component?.toJSON === 'function' ? component.toJSON() : component);
    if (!this.data.label.trim()) throw new RangeError('Collapsible item labels cannot be empty.');
    if (!components.length) throw new RangeError('Collapsible items need at least one component.');
    if (components.some((component) => ![1, 9, 10, 12, 13, 14].includes(component?.type))) {
      throw new TypeError('Collapsible items can contain action rows, sections, text, media galleries, files, or separators.');
    }
    return { ...this.data, components };
  }
}

export class CollapsibleBuilder {
  constructor(items = []) {
    this.items = items.map((item) => item instanceof CollapsibleItemBuilder ? item : new CollapsibleItemBuilder(item));
  }

  addItems(...items) {
    this.items.push(...items.flat().map((item) => item instanceof CollapsibleItemBuilder ? item : new CollapsibleItemBuilder(item)));
    return this;
  }

  toJSON() {
    if (this.items.length < 1 || this.items.length > 10) throw new RangeError('Collapsible components need 1 to 10 items.');
    return { type: ComponentTypes.COLLAPSIBLE, items: this.items.map((item) => item.toJSON()) };
  }
}

export class ActionRowBuilder {
  constructor(components = []) {
    this.components = [...components];
  }

  addComponents(...components) {
    this.components.push(...components.flat());
    return this;
  }

  toJSON() {
    const components = this.components.map((component) => (typeof component.toJSON === 'function' ? component.toJSON() : component));
    if (!components.length || components.length > 5) throw new RangeError('Discord action rows must contain 1 to 5 components.');
    if (components.some((component) => ![2, 3, 5, 6, 7, 8, 25].includes(component?.type))) throw new TypeError('Discord action rows can contain buttons, select menus, or overflow menus.');
    const selectCount = components.filter((component) => [3, 5, 6, 7, 8].includes(component?.type)).length;
    if (selectCount && components.length !== 1) throw new TypeError('A select menu must be the only component in its action row.');
    return {
      type: ComponentTypes.ACTION_ROW,
      components
    };
  }
}
