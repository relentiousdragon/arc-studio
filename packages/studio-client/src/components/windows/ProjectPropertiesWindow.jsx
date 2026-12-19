import React from 'react';
//
function formatBytes(value) {
  let size = Math.max(0, Number(value) || 0);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return `${size.toFixed(unit ? 1 : 0)} ${units[unit]}`;
}

function formatDate(value) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return 'Unknown';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp);
}

function formatCount(value) {
  return new Intl.NumberFormat().format(Math.max(0, Number(value) || 0));
}

function PropertyGroup({ title, className = '', items }) {
  return <section className="project-properties-section" aria-label={title}>
    <h2>{title}</h2>
    <div className={`project-properties-grid ${className}`}>
      {items.map(([label, value]) => <div className="project-properties-card" key={label}>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>)}
    </div>
  </section>;
}

export function ProjectPropertiesWindow({ data }) {
  const projectName = data.project?.name || 'Project';
  const plugins = Array.isArray(data.plugins) ? data.plugins : [];
  const activity = [
    ['Created', formatDate(data.project?.createdAt)],
    ['Last activity', formatDate(data.project?.lastActivity)]
  ];
  const contents = [
    ['Graphs', formatCount(data.graphCount)],
    ['Nodes', formatCount(data.nodeCount)],
    ['Connections', formatCount(data.connectionCount)],
    ['Media files', formatCount(data.mediaCount)]
  ];
  const storage = [
    ['Project size', formatBytes(data.totalBytes)],
    ['Without media', formatBytes(data.bytesWithoutMedia)],
    ['Media size', formatBytes(data.mediaBytes)]
  ];

  return <main className="project-properties-page">
    <header className="project-properties-heading">
      <img src="/arc.png" data-arc-theme-icon alt="ARC Studio" />
      <div>
        <span>Project properties</span>
        <h1>{projectName}</h1>
      </div>
    </header>
    <PropertyGroup title="Activity" className="is-activity" items={activity} />
    <PropertyGroup title="Contents" className="is-contents" items={contents} />
    <PropertyGroup title="Storage" className="is-storage" items={storage} />
    <section className="project-properties-section project-properties-plugins" aria-label="Project plugins">
      <h2>Project plugins <span>{plugins.length}</span></h2>
      {plugins.length
        ? <div className="project-properties-plugin-list">
          {plugins.map((plugin) => {
            const name = typeof plugin === 'string' ? plugin : plugin.name || plugin.id;
            const version = typeof plugin === 'string' ? '' : plugin.version;
            return <span className="project-properties-plugin" key={typeof plugin === 'string' ? plugin : plugin.id}>
              {name}{version ? <small>{version}</small> : null}
            </span>;
          })}
        </div>
        : <p>No project plugin requirements</p>}
    </section>
  </main>;
}
