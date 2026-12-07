import React from 'react';

const StatusBadge = ({ status, size = 'sm', ping = false }) => {
  const configs = {
    online: {
      text: 'Online',
      bg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      dot: 'bg-emerald-400'
    },
    active: {
      text: 'Active',
      bg: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
      dot: 'bg-cyan-400'
    },
    running: {
      text: 'Running',
      bg: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
      dot: 'bg-blue-400'
    },
    sent: {
      text: 'Sent (IR)',
      bg: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
      dot: 'bg-cyan-400'
    },
    pending: {
      text: 'Updating...',
      bg: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      dot: 'bg-amber-400'
    },
    offline: {
      text: 'Offline',
      bg: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
      dot: 'bg-rose-400'
    },
    idle: {
      text: 'Standby',
      bg: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
      dot: 'bg-slate-400'
    }
  };

  const current = configs[status] || configs.idle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium border rounded-full ${
        size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-sm'
      } ${current.bg}`}
    >
      <span className="relative flex h-2 w-2">
        {ping && (
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${current.dot}`}
          />
        )}
        <span className={`relative inline-flex rounded-full h-2 w-2 ${current.dot}`} />
      </span>
      {current.text}
    </span>
  );
};

export default StatusBadge;
