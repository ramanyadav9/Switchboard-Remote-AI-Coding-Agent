/**
 * Monochrome illustration of what Switchboard does: four surfaces (chat, coding agent,
 * research, API) patched by cables into one self-hosted gateway. Signal dots travel
 * along the cables; they are hidden when the user prefers reduced motion.
 */
export function GatewayIllustration({ className }: { className?: string }) {
  const cables = [
    { id: "c-chat", d: "M192 84 C 222 84, 214 200, 242 200" },
    { id: "c-agent", d: "M360 84 C 332 84, 346 200, 318 200" },
    { id: "c-api", d: "M192 340 C 222 340, 214 222, 242 222" },
    { id: "c-research", d: "M368 340 C 336 340, 346 222, 318 222" },
  ];
  return (
    <svg viewBox="0 0 560 420" className={className} role="img" aria-label="Chat, coding agent, research and API connected to one Switchboard gateway">
      <defs>
        <radialGradient id="hub-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1d1d20" />
          <stop offset="100%" stopColor="#141416" />
        </linearGradient>
      </defs>

      {/* geometry */}
      <circle cx="280" cy="211" r="118" fill="none" stroke="#ffffff" strokeOpacity="0.05" />
      <circle cx="280" cy="211" r="170" fill="none" stroke="#ffffff" strokeOpacity="0.035" strokeDasharray="2 6" />
      <circle cx="280" cy="211" r="90" fill="url(#hub-glow)" />

      {/* cables */}
      {cables.map((c) => (
        <path key={c.id} id={c.id} d={c.d} fill="none" stroke="#3b3b3f" strokeWidth="1.6" strokeLinecap="round" />
      ))}
      {[[192, 84], [360, 84], [192, 340], [368, 340], [242, 200], [318, 200], [242, 222], [318, 222]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.5" fill="#0b0b0c" stroke="#5a5a5f" strokeWidth="1.4" />
      ))}
      <g className="gateway-signal">
        {cables.map((c, i) => (
          <circle key={c.id} r="2.6" fill="#f4f4f5">
            <animateMotion dur="3.6s" repeatCount="indefinite" begin={`-${i * 0.9}s`} keyPoints={i % 2 ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear">
              <mpath href={`#${c.id}`} />
            </animateMotion>
          </circle>
        ))}
      </g>

      {/* chat */}
      <g>
        <rect x="24" y="36" width="168" height="96" rx="16" fill="url(#card)" stroke="#2c2c30" />
        <text x="40" y="58" fill="#a1a1a6" fontSize="11" fontWeight="500">Chat</text>
        <rect x="40" y="68" width="104" height="18" rx="9" fill="#2a2a2e" />
        <rect x="48" y="75" width="64" height="4" rx="2" fill="#6c6c72" />
        <rect x="82" y="96" width="94" height="22" rx="11" fill="#ececee" />
        <rect x="92" y="105" width="60" height="4" rx="2" fill="#2a2a2e" />
      </g>

      {/* agent */}
      <g>
        <rect x="360" y="24" width="176" height="122" rx="16" fill="url(#card)" stroke="#2c2c30" />
        <circle cx="378" cy="42" r="3" fill="#3b3b3f" />
        <circle cx="389" cy="42" r="3" fill="#3b3b3f" />
        <circle cx="400" cy="42" r="3" fill="#3b3b3f" />
        <text x="414" y="46" fill="#a1a1a6" fontSize="11" fontWeight="500">Coding agent</text>
        <text x="376" y="70" fill="#c7c7cc" fontSize="11">$ npm test</text>
        <rect x="376" y="80" width="142" height="12" rx="3" fill="#ffffff" fillOpacity="0.07" />
        <text x="381" y="89.5" fill="#e4e4e7" fontSize="9.5">+ return total.toFixed(2)</text>
        <rect x="376" y="96" width="142" height="12" rx="3" fill="#ffffff" fillOpacity="0.03" />
        <text x="381" y="105.5" fill="#7c7c82" fontSize="9.5">− return total</text>
        <text x="376" y="130" fill="#f4f4f5" fontSize="11" fontWeight="500">✓ 12 tests passed</text>
      </g>

      {/* hub */}
      <rect x="242" y="173" width="76" height="76" rx="22" fill="#18181a" stroke="#3b3b3f" />
      <g transform="translate(257.6 188.6) scale(1.4)">
        <rect width="32" height="32" rx="9" fill="#f4f4f5" />
        <path d="M9.5 10.5h4.2c3.3 0 3.3 11 6.6 11h2.2" fill="none" stroke="#0b0b0c" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="9" cy="10.5" r="2.6" fill="#0b0b0c" />
        <circle cx="23" cy="21.5" r="2.6" fill="#0b0b0c" />
      </g>
      <text x="280" y="272" textAnchor="middle" fill="#8e8e93" fontSize="10.5">your gateway</text>

      {/* api */}
      <g>
        <rect x="24" y="292" width="168" height="96" rx="16" fill="url(#card)" stroke="#2c2c30" />
        <text x="40" y="314" fill="#a1a1a6" fontSize="11" fontWeight="500">OpenAI-compatible API</text>
        <text x="40" y="340" fill="#e4e4e7" fontSize="11">POST /v1/chat/completions</text>
        <rect x="40" y="352" width="64" height="5" rx="2.5" fill="#3b3b3f" />
        <rect x="40" y="364" width="112" height="5" rx="2.5" fill="#2c2c30" />
      </g>

      {/* research */}
      <g>
        <rect x="368" y="286" width="168" height="108" rx="16" fill="url(#card)" stroke="#2c2c30" />
        <text x="384" y="308" fill="#a1a1a6" fontSize="11" fontWeight="500">Research</text>
        <rect x="384" y="320" width="128" height="5" rx="2.5" fill="#4a4a4f" />
        <rect x="384" y="332" width="108" height="5" rx="2.5" fill="#3b3b3f" />
        <rect x="384" y="344" width="122" height="5" rx="2.5" fill="#3b3b3f" />
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect x={384 + i * 26} y="362" width="20" height="16" rx="8" fill="#2a2a2e" />
            <text x={394 + i * 26} y="373.5" textAnchor="middle" fill="#c7c7cc" fontSize="9.5" fontWeight="600">{i + 1}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}
