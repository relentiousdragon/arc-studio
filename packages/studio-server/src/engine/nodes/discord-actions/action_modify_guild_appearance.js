export default {
  description: "Changes a server's own icon or banner. Requires Manage Server.",
  createdAt: '2026-12-19T10:11:00.000Z',
  type: 'action_modify_guild_appearance',
  category: 'Discord Actions',
  label: 'Change Server Appearance',
  color: '#f59e0b',
  inferredPermissions: ['Manage Server'],
  inputs: [
    { id: 'exec', label: 'Exec', type: 'exec', description: 'Runs Change Server Appearance.' },
    { id: 'guild_id', label: 'Server ID', type: 'string', defaultValue: '', description: 'ID of the server to update.' },
    { id: 'icon', label: 'Server Icon', type: 'string', defaultValue: '', description: 'Select project media, use an image URL or data URI, or connect an image value.' },
    { id: 'banner', label: 'Server Banner', type: 'string', defaultValue: '', description: 'Select project media, use an image URL or data URI, or connect an image value.' },
    { id: 'clear_icon', label: 'Clear Server Icon', type: 'boolean', defaultValue: false, description: 'Remove the server icon.' },
    { id: 'clear_banner', label: 'Clear Server Banner', type: 'boolean', defaultValue: false, description: 'Remove the server banner.' },
    { id: 'reason', label: 'Audit Log Reason', type: 'string', defaultValue: '', description: 'Reason recorded in the audit log.' }
  ],
  outputs: [
    { id: 'exec', label: 'Exec', type: 'exec', description: 'Continues after Change Server Appearance completes.' },
    { id: 'success', label: 'Success', type: 'boolean', description: 'Whether the server appearance was updated successfully.' },
    { id: 'server', label: 'Updated Server', type: 'object', description: 'Server object returned by Discord.' },
    { id: 'icon', label: 'Server Icon Hash', type: 'string', description: 'Updated server icon hash, or empty when no icon is set.' },
    { id: 'banner', label: 'Server Banner Hash', type: 'string', description: 'Updated server banner hash, or empty when no banner is set.' }
  ]
};
