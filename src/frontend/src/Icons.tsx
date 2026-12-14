const paths = {
  study: 'M2 9l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 9v8',
  guide: 'M2 4c4-1 7 0 10 2 3-2 6-3 10-2v14c-4-1-7 0-10 2-3-2-6-3-10-2z M12 6v14',
  library: 'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z',
  editor: 'M3 9h6v6H3z M15 3h6v6h-6z M15 16h6v6h-6z M9 12h3V6h3 M12 12v7h3',
  live: 'M4 3v18l16-9z',
  archive: 'M3 4h18v5H3z M5 9v12h14V9 M9 13h6',
  compare: 'M3 3v18h18 M7 17v-5 M12 17V6 M17 17v-8',
  generator: 'M2 13h4l3-8 5 15 3-9h5',
  gateway: 'M3 12h8 M11 12l8-7 M11 12l8 7 M15 5h4v4 M15 19h4v-4',
  service: 'M4 4h16v6H4z M4 14h16v6H4z M7 7h1 M7 17h1',
  database: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0 M4 6v12c0 4 16 4 16 0V6 M4 12c0 4 16 4 16 0',
  cache: 'M13 2L5 14h6l-1 8 9-13h-7z',
  external: 'M13 4h7v7 M20 4l-9 9 M9 6H4v14h14v-5'
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function LoginNetwork() {
  return (
    <div className="login-network" aria-hidden="true">
      <svg viewBox="0 0 480 330">
        {['M74 164H190', 'M190 164C256 164 227 75 300 75H405', 'M190 164C256 164 227 253 300 253H405'].map(
          d => (
            <g key={d}>
              <path d={d} className="network-wire" />
              <path d={d} className="network-packets" />
            </g>
          )
        )}
        {(
          [
            [74, 164, 'generator'],
            [190, 164, 'gateway'],
            [300, 75, 'service'],
            [405, 75, 'cache'],
            [300, 253, 'service'],
            [405, 253, 'database']
          ] as const
        ).map(([x, y, name]) => (
          <g key={x + '-' + y} transform={`translate(${x},${y})`}>
            <rect x="-22" y="-22" width="44" height="44" rx="9" />
            <g transform="translate(-10,-10)">
              <Icon name={name} />
            </g>
          </g>
        ))}
      </svg>
    </div>
  );
}
