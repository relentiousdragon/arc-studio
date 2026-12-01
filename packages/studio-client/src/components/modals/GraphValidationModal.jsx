import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, CircleAlert, ChevronDown, ChevronRight } from 'lucide-react';
import { Modal } from '../ui/Modal.jsx';
//
function GraphCheckIndicator() {
  return <span className="graph-check-indicator" aria-hidden="true" />;
}

export function GraphValidationModal({ isOpen, onClose, graphName, result, onTraceIssue }) {
  const [expandedGroups, setExpandedGroups] = useState(() => new Set());
  if (!result) return null;
  const errors = Array.isArray(result.errors) ? result.errors : [];
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const status = errors.length ? 'error' : warnings.length ? 'warning' : 'success';
  const issueLabel = errors.length
    ? `${errors.length} blocking issue${errors.length === 1 ? '' : 's'}${warnings.length ? ` · ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : ''}`
    : warnings.length
      ? `${warnings.length} warning${warnings.length === 1 ? '' : 's'}`
      : 'No issues';
  const reportedItems = Array.isArray(result.issueItems) ? result.issueItems : [];
  const items = (reportedItems.length ? reportedItems : [
    ...errors.map((message) => ({ message, kind: 'error', nodeId: result.errorNodeIds?.[message] })),
    ...warnings.map((message) => ({ message, kind: 'warning', nodeId: result.warningNodeIds?.[message] }))
  ]).filter((item, index, all) => all.findIndex((candidate) => candidate.kind === item.kind && candidate.message === item.message && candidate.nodeId === item.nodeId && candidate.graphId === item.graphId) === index);
  const groupedItems = new Map();
  for (const item of items) {
    const key = `${item.kind}\0${item.message}`;
    if (!groupedItems.has(key)) groupedItems.set(key, []);
    groupedItems.get(key).push(item);
  }
  const displayItems = [...groupedItems.entries()].flatMap(([key, groupItems]) => groupItems.length > 3
    ? [{ grouped: true, key, items: groupItems }]
    : groupItems.map((item, index) => ({ item, key: `${key}:${index}` })));
  const renderIssue = (item, key, showNode = false) => {
    const content = <>{item.kind === 'error' ? <AlertCircle size={14} /> : <CircleAlert size={14} />}<span>{item.message}{showNode && <small>{item.nodeName || (item.nodeId ? `Node ${item.nodeId}` : 'Related issue')}</small>}</span></>;
    const graphId = item.graphId || result.graphId;
    return item.nodeId && graphId
      ? <button key={key} type="button" className={`validation-item is-${item.kind} is-clickable`} title="Open graph and highlight node" onClick={() => { onClose?.(); onTraceIssue?.(graphId, item.nodeId); }}>{content}</button>
      : <div key={key} className={`validation-item is-${item.kind}`}>{content}</div>;
  };
  return <Modal
    isOpen={isOpen}
    onClose={onClose}
    title="Graph checks"
    subtitle={graphName || 'Untitled graph'}
    icon={GraphCheckIndicator}
    iconClassName={`graph-check-indicator-wrap is-${status}`}
    headerMeta={<span className={`graph-check-count is-${status}`} role="status">{issueLabel}</span>}
    maxWidth="lg"
    footer={<button className="studio-button" onClick={onClose}>Done</button>}
  >
    <div className="validation-list">
      {displayItems.map((entry) => {
        if (!entry.grouped) return renderIssue(entry.item, entry.key);
        const expanded = expandedGroups.has(entry.key);
        const first = entry.items[0];
        const GroupIcon = first.kind === 'error' ? AlertCircle : CircleAlert;
        return <section className={`validation-item-group is-${first.kind}`} key={entry.key}>
          <button type="button" className="validation-item validation-item-group-toggle" aria-expanded={expanded} onClick={() => setExpandedGroups((previous) => {
            const next = new Set(previous);
            if (next.has(entry.key)) next.delete(entry.key);
            else next.add(entry.key);
            return next;
          })}>
            <GroupIcon size={14} /><span>{first.message}</span><b>{entry.items.length}</b>{expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          {expanded && <div className="validation-item-group-children">{entry.items.map((item, index) => renderIssue(item, `${entry.key}:${index}`, true))}</div>}
        </section>;
      })}
      {!errors.length && !warnings.length && <div className="validation-empty"><CheckCircle2 size={16} /> Ready to run</div>}
    </div>
  </Modal>;
}
