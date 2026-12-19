import React from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';
//
export function ThemeReviewModal({ theme, warnings = [], onClose, onApply }) {
  if (!theme) return null;
  return <Modal
    isOpen
    onClose={onClose}
    title="Review theme file"
    subtitle={theme.name}
    icon={AlertTriangle}
    panelClassName="theme-review-modal"
    footer={<><Button variant="secondary" icon={X} onClick={onClose}>Cancel</Button><Button icon={Check} onClick={() => onApply(theme)}>Apply theme</Button></>}
  >
    <div className="theme-review-content">
      <p>Import theme assets & apply to ARC Studio?</p>
      <dl>
        <div><dt>Color roles</dt><dd>{Object.keys(theme.tokens.dark).length + Object.keys(theme.tokens.light).length}</dd></div>
        <div><dt>Custom icon</dt><dd>{theme.icon ? `${theme.icon.width} × ${theme.icon.height} PNG` : 'Not included'}</dd></div>
        <div><dt>Font</dt><dd>{theme.fonts ? theme.fonts.mimeType.replace('font/', '').toUpperCase() : 'Not included'}</dd></div>
        <div><dt>Font license</dt><dd>{theme.fonts?.license ? 'Included' : 'Not included'}</dd></div>
        <div><dt>Splash profile</dt><dd>{theme.splash?.profile || 'None'}</dd></div>
        <div><dt>Custom sounds</dt><dd>{theme.sounds ? 'Included' : 'Theme default'}</dd></div>
        <div><dt>Credit</dt><dd>{theme.credit?.text || 'Not included'}</dd></div>
        {theme.credit?.linkEnabled && theme.credit.url && <div><dt>Credit link</dt><dd>{theme.credit.url}</dd></div>}
      </dl>
      {theme.splash?.source && <p className="theme-review-warning">Custom shader runs in WebGL once enabled.</p>}
      {warnings.map((warning) => <p key={warning} className="theme-review-warning">{warning}</p>)}
    </div>
  </Modal>;
}