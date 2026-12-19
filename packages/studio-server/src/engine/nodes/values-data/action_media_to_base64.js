export default {
  description: 'Reads a project media reference at runtime and returns its Base64 text or data URL. File bytes are not saved in the graph.',
  createdAt: '2026-12-19T10:00:00.000Z',
  type: 'action_media_to_base64',
  category: 'Values & Data',
  label: 'Media to Base64',
  color: '#06b6d4',
  defaultData: {
    asset_id: '',
    format: 'base64'
  },
  editorControls: [
    {
      type: 'select',
      key: 'format',
      inputId: 'format',
      label: 'Output format',
      defaultValue: 'base64',
      options: [
        { value: 'base64', label: 'Base64' },
        { value: 'data_url', label: 'Data URL' }
      ]
    }
  ],
  inputs: [
    {
      id: 'exec',
      label: 'Exec',
      type: 'exec',
      description: 'Reads the selected media when execution reaches this node.'
    },
    {
      id: 'asset_id',
      label: 'Media ID',
      type: 'string',
      defaultValue: '',
      description: 'Project media asset ID from a Project Media node.'
    },
    {
      id: 'format',
      label: 'Output Format',
      type: 'string',
      defaultValue: 'base64',
      description: 'Return raw Base64 text or a complete data URL.'
    }
  ],
  outputs: [
    {
      id: 'exec',
      label: 'Exec',
      type: 'exec',
      description: 'Continues after the media is read.'
    },
    {
      id: 'data',
      label: 'Data',
      type: 'string',
      description: 'Base64 text or data URL selected by Output Format. Omitted from debug traces.'
    },
    {
      id: 'filename',
      label: 'File Name',
      type: 'string',
      description: 'Current file name in the active project media store.'
    },
    {
      id: 'content_type',
      label: 'MIME Type',
      type: 'string',
      description: 'Current MIME type in the active project media store.'
    },
    {
      id: 'byte_size',
      label: 'Size (bytes)',
      type: 'number',
      description: 'Size of the file before Base64 encoding.'
    },
    {
      id: 'success',
      label: 'Success',
      type: 'boolean',
      description: 'True when the media file was read and converted.'
    },
    {
      id: 'error',
      label: 'Error',
      type: 'string',
      description: 'Reason the media file could not be read.'
    }
  ]
};
