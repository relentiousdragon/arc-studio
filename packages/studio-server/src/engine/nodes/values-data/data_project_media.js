export default {
  description: 'Selects a file from this project and exposes its media ID and metadata. The graph stores only the ID.',
  createdAt: '2026-12-19T10:00:00.000Z',
  type: 'data_project_media',
  category: 'Values & Data',
  label: 'Project Media',
  color: '#06b6d4',
  defaultData: {
    asset_id: ''
  },
  inputs: [
    {
      id: 'asset_id',
      label: 'Media ID',
      type: 'string',
      defaultValue: '',
      description: 'Project media asset ID. The selected file is used when this input is not connected.'
    }
  ],
  outputs: [
    {
      id: 'asset_id',
      label: 'Media ID',
      type: 'string',
      description: 'Reference to the selected media in the active project.'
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
      description: 'Current file size in bytes.'
    },
    {
      id: 'exists',
      label: 'Exists',
      type: 'boolean',
      description: 'True when the media ID exists in the active project.'
    },
    {
      id: 'error',
      label: 'Error',
      type: 'string',
      description: 'Reason the media reference could not be resolved.'
    }
  ]
};
