export function VillageBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-75 select-none"
    >
      {/* Slow drifting cloud shadows */}
      <div className="coc-cloud absolute top-[10%] left-0 h-28 w-[34vw] min-w-[220px] rounded-full bg-[#2f6d12]/16 blur-xl" />
      <div
        className="coc-cloud absolute top-[58%] left-0 h-32 w-[40vw] min-w-[260px] rounded-full bg-[#2f6d12]/14 blur-xl"
        style={{ animationDelay: "-20s", animationDuration: "52s" }}
      />

      {/* Sparkling animated corner stream (top-right) */}
      <svg
        viewBox="0 0 280 260"
        className="absolute top-0 right-0 h-[150px] w-[165px] opacity-80 sm:h-[200px] sm:w-[220px]"
        fill="none"
      >
        <path
          d="M120 -10 C118 60, 175 100, 290 120 L290 -10 Z"
          fill="#26160a"
        />
        <path
          d="M126 -10 C124 55, 180 94, 290 113 L290 -10 Z"
          fill="#70cfff"
        />
        <path
          d="M142 -10 C140 46, 190 80, 290 96 L290 -10 Z"
          fill="#249df0"
        />
        {/* Sandy bank highlight */}
        <path
          d="M112 -10 C110 68, 172 110, 290 132"
          stroke="#d9c38c"
          strokeWidth="12"
          strokeLinecap="round"
          opacity="0.7"
        />
        {/* Animated white water shimmer streaks */}
        <g className="coc-shimmer" stroke="#e8f9ff" strokeWidth="4" strokeLinecap="round">
          <path d="M168 22 L195 44" />
          <path d="M214 60 L248 76" />
        </g>
        <g
          className="coc-shimmer"
          stroke="#ffffff"
          strokeWidth="3.5"
          strokeLinecap="round"
          style={{ animationDelay: "-1.3s" }}
        >
          <path d="M196 14 L224 30" />
          <path d="M240 44 L268 54" />
        </g>
      </svg>

      {/* Cobblestone path strip (bottom-center peeking subtly) */}
      <svg
        viewBox="0 0 220 90"
        className="absolute bottom-0 left-[22%] hidden h-[70px] w-[190px] opacity-85 lg:block"
      >
        <g stroke="#26160a" strokeWidth="3">
          <ellipse cx="42" cy="54" rx="22" ry="12" fill="#d3cbb8" />
          <ellipse cx="88" cy="44" rx="18" ry="10" fill="#bfb6a0" />
          <ellipse cx="132" cy="58" rx="24" ry="12" fill="#d9d2bf" />
          <ellipse cx="176" cy="42" rx="17" ry="10" fill="#c7bead" />
          <ellipse cx="70" cy="72" rx="19" ry="9" fill="#cfc7b4" />
          <ellipse cx="152" cy="78" rx="16" ry="8" fill="#bfb6a0" />
        </g>
      </svg>

      {/* Left border pine cluster + mossy boulder + campfire */}
      <svg
        viewBox="0 0 220 340"
        className="absolute bottom-14 -left-8 h-[210px] w-[140px] md:bottom-2 md:-left-4 md:h-[260px] md:w-[175px]"
      >
        {/* Ground shadow */}
        <ellipse cx="88" cy="242" rx="68" ry="18" fill="#47911c" opacity="0.55" />

        {/* Back pine (slower sway) */}
        <g className="coc-sway-slow">
          <rect x="40" y="138" width="16" height="36" rx="4" fill="#6e3f1c" stroke="#26160a" strokeWidth="3" />
          <polygon points="48,28 12,92 84,92" fill="#3a8a1e" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="48,54 8,118 88,118" fill="#4ca824" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="48,84 4,146 92,146" fill="#5ec42b" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="48,38 30,68 48,64" fill="#9cf75c" opacity="0.45" />
        </g>

        {/* Front pine */}
        <g className="coc-sway">
          <rect x="92" y="182" width="16" height="38" rx="4" fill="#6e3f1c" stroke="#26160a" strokeWidth="3" />
          <polygon points="100,82 68,140 132,140" fill="#3d911c" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="100,112 62,168 138,168" fill="#55b827" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="100,138 56,192 144,192" fill="#6dd633" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
        </g>

        {/* Mossy boulder */}
        <g>
          <path d="M22 252 Q24 222 52 220 Q80 220 84 252 Z" fill="#9aa2a8" stroke="#26160a" strokeWidth="3.5" />
          <path d="M28 238 Q42 222 66 226 Q52 236 28 238 Z" fill="#6bc531" />
          <ellipse cx="42" cy="233" rx="6" ry="3" fill="#d7dce0" opacity="0.7" />
        </g>

        {/* Flickering campfire + stones + rising embers */}
        <g transform="translate(132, 232)">
          <ellipse cx="26" cy="40" rx="26" ry="10" fill="#47911c" opacity="0.6" />
          <line x1="8" y1="38" x2="44" y2="26" stroke="#6e3f1c" strokeWidth="8" strokeLinecap="round" />
          <line x1="8" y1="26" x2="44" y2="38" stroke="#8f562b" strokeWidth="8" strokeLinecap="round" />
          <circle cx="10" cy="40" r="6" fill="#9aa2a8" stroke="#26160a" strokeWidth="2.5" />
          <circle cx="26" cy="44" r="6.5" fill="#b4bcc2" stroke="#26160a" strokeWidth="2.5" />
          <circle cx="42" cy="40" r="6" fill="#8b9499" stroke="#26160a" strokeWidth="2.5" />
          <g className="coc-flicker">
            <path d="M26 4 C14 20 12 30 26 36 C40 30 38 20 26 4 Z" fill="#ff7a18" stroke="#26160a" strokeWidth="2.5" />
            <path d="M26 14 C19 23 19 30 26 34 C33 30 33 23 26 14 Z" fill="#ffdf33" />
          </g>
          {/* Rising orange embers */}
          <circle className="coc-ember" cx="22" cy="14" r="2.8" fill="#ff9900" />
          <circle className="coc-ember" cx="30" cy="12" r="2.2" fill="#fff4a3" style={{ animationDelay: "-0.8s" }} />
          <circle className="coc-ember" cx="26" cy="18" r="2.4" fill="#ff6a3d" style={{ animationDelay: "-1.5s" }} />
        </g>

        {/* Red-capped mushroom ring */}
        <g transform="translate(30, 272)">
          <rect x="10" y="14" width="6" height="10" rx="2" fill="#fbf4df" stroke="#26160a" strokeWidth="2" />
          <path d="M4 15 Q13 2 22 15 Z" fill="#e63232" stroke="#26160a" strokeWidth="2" />
          <circle cx="10" cy="10" r="1.7" fill="#ffffff" />
          <circle cx="16" cy="11" r="1.4" fill="#ffffff" />

          <rect x="34" y="20" width="5" height="9" rx="2" fill="#fbf4df" stroke="#26160a" strokeWidth="2" />
          <path d="M29 21 Q36.5 10 44 21 Z" fill="#e63232" stroke="#26160a" strokeWidth="2" />
          <circle cx="35" cy="17" r="1.3" fill="#ffffff" />
        </g>

        {/* Yellow wildflowers */}
        <g>
          <circle cx="98" cy="264" r="4.5" fill="#ffdf33" stroke="#26160a" strokeWidth="1.5" />
          <circle cx="98" cy="264" r="1.8" fill="#ff9900" />
          <circle cx="110" cy="276" r="4" fill="#fff4a3" stroke="#26160a" strokeWidth="1.5" />
          <circle cx="110" cy="276" r="1.5" fill="#ff9900" />
          <circle cx="88" cy="292" r="4.5" fill="#ffdf33" stroke="#26160a" strokeWidth="1.5" />
          <circle cx="88" cy="292" r="1.7" fill="#ff9900" />
        </g>
      </svg>

      {/* Right border swaying pines + boulders + wildflowers */}
      <svg
        viewBox="0 0 210 290"
        className="absolute right-0 bottom-6 hidden h-[210px] w-[150px] lg:block lg:h-[250px] lg:w-[180px]"
      >
        <ellipse cx="132" cy="212" rx="60" ry="16" fill="#47911c" opacity="0.55" />
        <g className="coc-sway-slow">
          <rect x="148" y="138" width="16" height="36" rx="4" fill="#6e3f1c" stroke="#26160a" strokeWidth="3" />
          <polygon points="156,28 122,90 190,90" fill="#3a8a1e" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="156,56 116,118 196,118" fill="#4ea924" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="156,88 110,146 202,146" fill="#64cb2e" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
        </g>

        <g className="coc-sway">
          <rect x="104" y="176" width="15" height="34" rx="4" fill="#6e3f1c" stroke="#26160a" strokeWidth="3" />
          <polygon points="111.5,84 82,138 141,138" fill="#3d911c" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="111.5,114 76,164 147,164" fill="#55b827" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="111.5,138 72,184 151,184" fill="#6dd633" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
        </g>

        {/* Mossy boulder + mushrooms */}
        <path d="M138 228 Q140 202 164 200 Q188 202 192 228 Z" fill="#9aa2a8" stroke="#26160a" strokeWidth="3.5" />
        <path d="M144 214 Q158 202 178 206 Q164 216 144 214 Z" fill="#6bc531" />
        <g transform="translate(86, 224)">
          <rect x="8" y="14" width="5.5" height="9" rx="2" fill="#fbf4df" stroke="#26160a" strokeWidth="2" />
          <path d="M3 15 Q10.8 4 19 15 Z" fill="#e63232" stroke="#26160a" strokeWidth="2" />
          <circle cx="9" cy="11" r="1.4" fill="#ffffff" />
        </g>
        <circle cx="64" cy="242" r="4.5" fill="#ffdf33" stroke="#26160a" strokeWidth="1.5" />
        <circle cx="64" cy="242" r="1.7" fill="#ff9900" />
        <circle cx="76" cy="256" r="3.8" fill="#fff4a3" stroke="#26160a" strokeWidth="1.5" />
        <circle cx="76" cy="256" r="1.4" fill="#ff9900" />
      </svg>

      {/* Top-left subtle pine & wildflower accent */}
      <svg
        viewBox="0 0 140 160"
        className="absolute top-0 -left-3 hidden h-[130px] w-[115px] md:block"
      >
        <g className="coc-sway">
          <rect x="44" y="96" width="14" height="30" rx="4" fill="#6e3f1c" stroke="#26160a" strokeWidth="3" />
          <polygon points="51,14 20,66 82,66" fill="#3a8a1e" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
          <polygon points="51,42 14,98 88,98" fill="#5ec42b" stroke="#26160a" strokeWidth="3.5" strokeLinejoin="round" />
        </g>
        <circle cx="98" cy="48" r="4.5" fill="#ffdf33" stroke="#26160a" strokeWidth="1.5" />
        <circle cx="98" cy="48" r="1.6" fill="#ff9900" />
      </svg>

      {/* Floating golden fireflies */}
      <span className="coc-firefly absolute top-[22%] left-[14%] h-2.5 w-2.5 rounded-full bg-[#fff4a3] shadow-[0_0_12px_4px_#ffdf33]" />
      <span
        className="coc-firefly absolute top-[34%] right-[12%] h-2 w-2 rounded-full bg-[#fff4a3] shadow-[0_0_12px_4px_#ffdf33]"
        style={{ animationDelay: "-2.1s", animationDuration: "8.2s" }}
      />
      <span
        className="coc-firefly absolute bottom-[26%] left-[20%] h-2.5 w-2.5 rounded-full bg-[#ffdf33] shadow-[0_0_12px_4px_#ff9900]"
        style={{ animationDelay: "-4.4s", animationDuration: "6.4s" }}
      />
      <span
        className="coc-firefly absolute right-[20%] bottom-[18%] h-2 w-2 rounded-full bg-[#fff4a3] shadow-[0_0_12px_4px_#ffdf33]"
        style={{ animationDelay: "-1.2s", animationDuration: "7.6s" }}
      />
    </div>
  );
}

