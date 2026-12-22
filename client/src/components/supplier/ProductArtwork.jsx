export default function ProductArtwork({ kind }) {
  return <svg className="sp-product-art" viewBox="0 0 240 112" role="img" aria-label={`${kind || "Product"} illustration`}>
    <rect width="240" height="112" fill="#e9ecea" />
    <ellipse cx="120" cy="94" rx="91" ry="9" fill="#d1d6d2" />
    {kind === "cement" && [0, 1].map((n) => <g key={n} transform={`translate(${n * 9} ${n * -38})`}>
      <path d="M33 67Q36 61 47 60L185 58Q198 60 200 68L198 87Q190 94 179 94L43 94Q32 92 31 85z" fill="#caa776" stroke="#b29163" />
      <path d="M37 66Q91 61 188 62L198 69 193 84 43 88z" fill="#dec397" />
      <path d="M42 88l147-3 8-5M38 69l4 17" fill="none" stroke="#b19165" />
      <text x="113" y="80" textAnchor="middle" fill="#176344" fontSize="15" fontWeight="700" fontFamily="Arial,sans-serif">CEMENT</text>
    </g>)}
    {kind === "steel" && Array.from({ length: 9 }, (_, n) => <g key={n} transform={`translate(${n % 3 * 12} ${Math.floor(n / 3) * 12})`}>
      <path d="M28 77L161 22Q168 21 171 27L39 86z" fill="#778286" stroke="#535e61" />
      <path d="M36 77l129-53" stroke="#cbd0d0" strokeWidth="3" />
      <ellipse cx="34" cy="81" rx="5" ry="4" fill="#495255" transform="rotate(-25 34 81)" />
    </g>)}
    {kind === "paint" && [0, 1].map(n => <g key={n} transform={`translate(${n * 91} ${n * -5})`}>
      <path d="M31 36h70l-7 54q-28 9-56 0z" fill={n ? "#f3f1e9" : "#e9f5f8"} stroke="#bcc9c8" />
      <path d="M35 51h62l-3 29H39z" fill={n ? "#d5a329" : "#159bc9"} />
      <path d="M43 57h44v11H43z" fill="#f7fbf8" />
      <ellipse cx="66" cy="36" rx="36" ry="7" fill={n ? "#b88b21" : "#fbfdfc"} stroke="#b8c5c4" />
      <path d="M34 45q-10 18 3 27M99 45q9 17-3 27" fill="none" stroke="#a6b3b0" strokeWidth="2" />
    </g>)}
    {kind === "pipe" && Array.from({ length: 6 }, (_, n) => <g key={n} transform={`translate(${n % 3 * 22} ${Math.floor(n / 3) * 19})`}>
      <path d="M28 64l113-37q12 2 12 14L39 80z" fill="#d2d6d3" stroke="#aeb5b1" />
      <ellipse cx="34" cy="72" rx="9" ry="10" fill="#e7e9e6" stroke="#aeb5b1" /><ellipse cx="34" cy="72" rx="5" ry="6" fill="#89938d" />
    </g>)}
    {kind === "roof" && <g transform="translate(24 17)">
      <path d="M4 51l124-44 79 28-125 47z" fill="#388ce0" stroke="#2474bf" />
      {Array.from({ length: 9 }, (_, n) => <path key={n} d={`M${8+n*9} ${51+n*3.3}l124-44`} stroke="#6db7f3" strokeWidth="5" />)}
      <path d="M82 82l125-47v5L82 88 4 57v-6z" fill="#236fb8" />
    </g>}
    {!['cement', 'steel', 'paint', 'pipe', 'roof'].includes(kind) && <g fill="none" stroke="#60927b" strokeWidth="3"><path d="M92 38l28-14 28 14v34l-28 15-28-15zM92 38l28 15 28-15M120 53v34" /></g>}
  </svg>;
}
