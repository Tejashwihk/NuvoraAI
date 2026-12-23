export function groupConversationsByDate(conversations) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;

  const groups = [
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Previous 7 days', items: [] },
    { label: 'Older', items: [] },
  ];

  for (const conv of conversations) {
    // Server stores UTC timestamps as 'YYYY-MM-DD HH:MM:SS'
    const iso = conv.updatedAt?.includes('T')
      ? conv.updatedAt
      : `${(conv.updatedAt || '').replace(' ', 'T')}Z`;
    const time = Date.parse(iso);
    if (Number.isNaN(time) || time >= startOfToday) {
      groups[0].items.push(conv);
    } else if (time >= startOfToday - oneDay) {
      groups[1].items.push(conv);
    } else if (time >= startOfToday - 7 * oneDay) {
      groups[2].items.push(conv);
    } else {
      groups[3].items.push(conv);
    }
  }

  return groups.filter((g) => g.items.length > 0);
}

export function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(ts) {
  if (!ts) return '';
  const iso = ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function triggerDownload(url, fallbackName) {
  const a = document.createElement('a');
  a.href = url;
  if (fallbackName) a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
