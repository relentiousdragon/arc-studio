import React from 'react';
import { Modal } from './Modal.jsx';
import { Button } from './Button.jsx';
//
export function AssetImportConfirmation({ summary, onCancel, onConfirm }) {
  if (!summary) return null;
  return (
    <Modal
      isOpen
      onClose={onCancel}
      title="Import asset?"
      subtitle="Review the file contents before they are added to this studio."
      maxWidth="lg"
      footer={<>
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" onClick={onConfirm}>Import asset</Button>
      </>}
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <div style={{ display: 'grid', gap: 6 }}>
          <strong style={{ overflowWrap: 'anywhere' }}>{summary.fileName}</strong>
          <span style={{ color: 'var(--text-secondary)' }}>{summary.fileSize} · exported {summary.exportedAt}</span>
        </div>
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px 16px', margin: 0 }}>
          {summary.details.map(([label, value]) => <React.Fragment key={label}>
            <dt style={{ color: 'var(--text-secondary)' }}>{label}</dt>
            <dd style={{ margin: 0, textAlign: 'right' }}>{value.toLocaleString()}</dd>
          </React.Fragment>)}
          <dt style={{ color: 'var(--text-secondary)' }}>Attachments</dt>
          <dd style={{ margin: 0, textAlign: 'right' }}>{summary.attachments.length} · {summary.attachmentBytes}</dd>
        </dl>
        {summary.attachments.length > 0 && <div style={{ display: 'grid', gap: 5 }}>
          <strong>Files included</strong>
          <ul style={{ display: 'grid', gap: 4, margin: 0, paddingLeft: 20 }}>
            {summary.attachments.map((attachment, index) => <li key={`${attachment.name}-${index}`}>
              <span style={{ overflowWrap: 'anywhere' }}>{attachment.name}</span>
              <span style={{ color: 'var(--text-secondary)' }}> · {attachment.size}</span>
            </li>)}
          </ul>
        </div>}
      </div>
    </Modal>
  );
}
