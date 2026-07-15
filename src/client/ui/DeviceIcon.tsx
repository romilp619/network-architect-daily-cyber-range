type DeviceIconProps = {
  kind?: 'switch' | 'sandbox' | 'endpoint' | 'network' | 'security' | 'server' | 'infrastructure';
  status?: 'online' | 'warning' | 'offline';
};

export const DeviceIcon = ({ kind = 'switch', status = 'online' }: DeviceIconProps) => {
  const accent = status === 'online' ? '#67dca8' : status === 'warning' ? '#efc65a' : '#f06d78';
  if (kind === 'sandbox') {
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true" className="device-svg">
        <path d="M11 22h42v29H11z" fill="#142b3a" stroke="#6ea8c9" strokeWidth="2" />
        <path d="M17 17h30l6 5H11z" fill="#27485a" />
        <circle cx="20" cy="36" r="3" fill={accent} />
        <path d="M28 34h18M28 40h14" stroke="#7896a7" strokeWidth="2" />
      </svg>
    );
  }
  if (kind === 'endpoint') return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="device-svg"><rect x="9" y="10" width="46" height="32" rx="4" fill="#132c3b" stroke="#67b8d7" strokeWidth="2" /><rect x="15" y="16" width="34" height="20" rx="2" fill="#07131d" /><circle cx="20" cy="26" r="3" fill={accent} /><path d="M28 43v7m-12 0h24" stroke="#7896a7" strokeWidth="3" strokeLinecap="round" /></svg>
  );
  if (kind === 'security') return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="device-svg"><path d="M32 6 53 14v16c0 14-9 23-21 28C20 53 11 44 11 30V14Z" fill="#3c202d" stroke="#e37982" strokeWidth="2" /><path d="m22 32 7 7 14-17" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
  );
  if (kind === 'server') return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="device-svg"><rect x="13" y="6" width="38" height="52" rx="4" fill="#153746" stroke="#67cbb5" strokeWidth="2" />{[15, 31, 47].map((y) => <g key={y}><rect x="19" y={y - 5} width="26" height="10" rx="2" fill="#07131d" /><circle cx="23" cy={y} r="2" fill={accent} /></g>)}</svg>
  );
  if (kind === 'infrastructure') return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="device-svg"><path d="M15 47h35a10 10 0 0 0 0-20 16 16 0 0 0-30-4 12 12 0 0 0-5 24Z" fill="#193c52" stroke="#76b7df" strokeWidth="2" /><path d="M23 37h18" stroke={accent} strokeWidth="3" strokeLinecap="round" /></svg>
  );
  if (kind === 'network') return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="device-svg"><ellipse cx="32" cy="32" rx="25" ry="17" fill="#173d59" stroke="#68aee0" strokeWidth="2" /><path d="m19 32 8-7m-8 7 8 7m18-7-8-7m8 7-8 7M32 20v24" stroke="#d9f5ff" strokeWidth="2.5" strokeLinecap="round" /><circle cx="32" cy="32" r="3" fill={accent} /></svg>
  );
  return (
    <svg viewBox="0 0 96 64" aria-hidden="true" className="device-svg">
      <rect x="10" y="19" width="76" height="34" rx="5" fill="#17394a" stroke="#6ea8c9" strokeWidth="2" />
      <path d="M10 19h76l-9-9H22z" fill="#294b5c" />
      {[22, 35, 48, 61, 74].map((x) => <circle key={x} cx={x} cy="29" r="2.5" fill={accent} />)}
      {[22, 35, 48, 61, 74].map((x) => <rect key={x} x={x - 5} y="38" width="10" height="8" rx="1" fill="#07131d" />)}
    </svg>
  );
};
