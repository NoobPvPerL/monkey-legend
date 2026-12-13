// Static illustration from the approved campus board study, with local SVG references.
export default function CampusBoard({local=false}:{local?:boolean}){
 const caption=local?'MONKEY LEGEND / LOCAL TABLE':'MONKEY LEGEND / FRIENDS ONLINE';
 return <>
<svg width="0" height="0" style={{position:"absolute"}} aria-hidden="true"><defs>
<filter id="entry-grain"><feTurbulence baseFrequency=".73" type="fractalNoise" numOctaves="3" stitchTiles="stitch"/></filter>
</defs></svg>

<div className="entry-board">
<svg className="entry-poster" viewBox="0 0 600 680" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={`高唐校园，十五个地点，三十二格战场。${caption}`}>
<defs>
<linearGradient id="entry-sky" x2="0" y2="1"><stop stopColor="#79b7a2"/><stop offset=".75" stopColor="#dce5b7"/><stop offset="1" stopColor="#f3da98"/></linearGradient>
<pattern id="entry-grid" width="44" height="44" patternUnits="userSpaceOnUse"><path d="M44 0H0V44" fill="none" stroke="#225a46" opacity=".14"/></pattern>
<pattern id="entry-windows" width="33" height="54" patternUnits="userSpaceOnUse" x="1" y="0"><path d="M5 4h21v33H5z" fill="#fce0a1"/><path d="M8 7h15v27H8z" fill="#215045"/><path d="M15 7v27M8 17h15" stroke="#e7c38c" strokeWidth="2"/></pattern>
<g id="entry-wing"><path fill="#c77642" stroke="#70412d" strokeWidth="2" d="M0 0H210V140H0z"/><path fill="#a65034" d="M0 9h210v7H0zM0 65h210v8H0z"/><path fill="#f7d28e" d="M0 4h210v6H0zM0 60h210v5H0zM0 111h210v8H0z"/><path fill="url(#entry-windows)" d="M0 16h206v94H0z" transform="translate(0 12)"/><path fill="#375e4d" stroke="#163e35" strokeWidth="3" d="M-8 0l26-36h175l23 36z"/><path d="M-9 0h226" stroke="#f4d798" strokeWidth="6"/></g>
<g id="entry-tree">
<path d="M0 0q-12 50-43 99h17l-28 43h38l-16 20h72l-15-20h24l-22-43h12Z" fill="#286552"/>
<path d="M0 0q10 48 39 99H27l22 43H25l15 20H-1Z" fill="#164e41"/>
<path d="M0 39v159m-19-74 19 13 21-30m-34-25 13 15 13-21" fill="none" stroke="#153e34" strokeWidth="5"/></g>
<g id="entry-shrub"><path d="M0 28C-35-42 15-65 36-34 58-61 87-44 88-20 127-30 126 9 106 26Z" fill="#5d925b"/><path d="M-9 28Q8-13 45 2q32-30 54-8 22-2 24 34Z" fill="#215344"/></g>
<g id="entry-bird"><path d="M0 0q9-5 17 5Q24-5 36-3" fill="none" stroke="#153e34" strokeWidth="3.3" strokeLinecap="round"/></g>
</defs>
<rect width="600" height="680" fill="#fff1cb"/>
<rect x="13" y="13" width="574" height="654" fill="none" stroke="#507b69" strokeWidth="1.8"/>
<rect x="24" y="66" width="552" height="536" rx="2" fill="url(#entry-sky)"/>
<svg x="24" y="66" width="552" height="536" viewBox="0 0 552 536" overflow="hidden">
<rect width="552" height="536" fill="url(#entry-grid)"/>
<circle cx="382" cy="160" r="107" fill="#ffda82"/>
<g fill="#fff1c9"><path d="M167 114q0-13 24-12 9-21 31-16 7-30 37-28 23 2 31 24 17-5 27 12 24-4 30 10h29l9 10z"/><path d="M412 176q8-17 34-11 1-20 21-18 6-34 35-30 24 2 31 26 13-9 32 4l35 29z"/><path d="M107 247q7-16 34-11 3-23 32-19 10-14 26-14 28-2 36 20 14-5 24 8l32 4 9 12z"/></g>
<g stroke="#f7ecc3" strokeLinecap="round" strokeWidth="4"><path d="M242 129h69m12 0h15m107 64h63m-253-5h35"/></g>
<use href="#entry-bird" transform="translate(391 60) rotate(-9)"/><use href="#entry-bird" transform="translate(440 47) scale(.63)"/><use href="#entry-bird" transform="translate(425 91) scale(.53)"/>
<path d="M-20 314Q86 237 159 298 239 247 300 293 390 226 486 284 516 257 570 252V430H-20" fill="#84a369"/>
<path d="M-40 368Q70 289 175 325 277 284 346 319 438 289 592 292V440H-40" fill="#56825c"/>
<use href="#entry-wing" transform="translate(104 330)"/><use href="#entry-wing" transform="translate(391 330)"/>
<g strokeLinejoin="round">
<path d="M318 148v-54" stroke="#244739" strokeWidth="3"/>
<path d="M319 96q20-9 43 0l-11 7 9 9q-17-7-41 1" fill="#bf442c"/>
<path d="M275 209h86v152h-86z" fill="#bc5e37" stroke="#72432e" strokeWidth="3"/>
<path d="M285 205h65v100h-65z" fill="#f7d28f"/>
<path d="M266 209v-8l13-7 39-53 39 53 13 7v8z" fill="#205043" stroke="#143e36" strokeWidth="3"/>
<path d="M318 143v55h40M280 195l38-52-20 55" stroke="#387461" strokeWidth="4" fill="none"/>
<path d="M264 210h108M270 282h96" stroke="#ffe8a6" strokeWidth="7"/>
<circle cx="318" cy="245" r="27" fill="#fff4cf" stroke="#163f36" strokeWidth="5"/>
<path d="M318 223v5m0 34v5m-22-22h5m34 0h5m-22-15v15l12 8" fill="none" stroke="#173e34" strokeWidth="3" strokeLinecap="round"/>
<path d="M245 322h146v144H245z" fill="#db8d50" stroke="#803e2d" strokeWidth="3"/>
<path d="M234 327l84-50 84 50z" fill="#fbda93" stroke="#234e42" strokeWidth="5"/>
<path d="M260 318l58-33 58 33z" fill="#b76240"/>
<path d="M318 293l3 7 8 1-6 6 1 7-6-3-7 3 1-7-5-6 8-1z" fill="#ffdf8f"/>
<path d="M239 331h158M242 351h152" stroke="#f9dc98" strokeWidth="7"/>
<path d="M284 464v-50a34 34 0 0 1 68 0v50" fill="#173e34" stroke="#f6d296" strokeWidth="8"/>
<path d="M318 385v78m-29-44h58" stroke="#7c916f" strokeWidth="3"/>
<path d="M253 358h15v103h-15zM367 358h15v103h-15z" fill="#ffdda0"/>
<path d="M248 362h25m89 0h25m-139 90h25m89 0h25" stroke="#fff1bd" strokeWidth="6"/>
<path d="M237 465h162m-172 9h182" stroke="#674831" strokeWidth="9"/>
<path d="M237 461h162m-172 9h182" stroke="#f9d895" strokeWidth="7"/>
</g>
<path d="M-4 481q100-45 253-1 110-16 328-20v100H-4" fill="#85a35b"/>
<path d="M237 479h164l134 65H77z" fill="#fad995"/>
<path d="M231 492h176m-221 21h182m21 0h51m-140-18-24 18m118-17 37 38" stroke="#c69451" strokeWidth="2" fill="none"/>
<use href="#entry-tree" transform="translate(40 280) scale(1.1)"/><use href="#entry-tree" transform="translate(140 325) scale(.85)"/>
<use href="#entry-tree" transform="translate(495 232) scale(1.25)"/><use href="#entry-tree" transform="translate(542 300) scale(1.1)"/>
<use href="#entry-shrub" transform="translate(-24 454) scale(1.5)"/><use href="#entry-shrub" transform="translate(100 461) scale(.9)"/><use href="#entry-shrub" transform="translate(424 453) scale(1.1)"/>
<path d="M-30 530q13-46 59-30 23-43 58 0 42-15 78 16 27-5 45 22H-30M395 550q10-30 39-32 30-31 73-16 17-31 62-38v86" fill="#124738"/>
<g stroke="#e5bf67" strokeWidth="4" strokeLinecap="round"><path d="M94 519l-12-11m16 10 6-16m-25 20-13-3m66 14 6-11m-7 12-6-12M466 531l-7-11m12 9 4-10"/></g>
<g transform="rotate(-4 113 170)" fill="#123e33">
<g transform="translate(29 28) scale(.65)">
<path d="M88 8Q95-3 122 6T139 33Q132 38 115 29ZM4 52Q36 53 75 46L183 31Q220 28 229 41Q232 49 206 49Q121 53 37 71Q17 73 4 61Z"/>
<path fillRule="evenodd" d="M51 84Q78 88 137 76Q157 72 174 67Q199 72 196 84L179 104Q184 111 175 114L91 126Q83 145 77 125Q67 99 51 84M78 92L156 83Q173 81 164 104L91 117Z"/>
<path d="M12 150L36 154Q111 151 189 137Q207 132 228 146Q244 154 235 166Q228 181 228 219Q224 262 197 274Q191 276 183 263Q179 253 155 240Q142 230 166 236Q202 247 205 224L207 168Q208 149 185 151L38 166Q42 190 39 244Q35 276 25 269Q16 259 19 224L19 188Q17 166 12 150Z"/>
<path fillRule="evenodd" d="M64 180Q92 183 145 174Q160 167 177 179Q186 182 177 193L165 210Q174 218 160 220L96 226Q89 243 84 230Q79 203 64 180M91 192L148 186L143 211L97 217Z"/>
</g>
<g transform="translate(29 221) scale(.64)" stroke="#ffefbf" strokeWidth="6" strokeLinejoin="round" paintOrder="stroke fill">
<path d="M97 4Q114-7 138 11Q147 23 139 29Q132 34 97 4M49 54Q84 62 175 36Q199 27 210 41Q204 49 161 56L77 71Q77 177 30 242Q11 268 1 270Q52 198 55 93Q56 75 49 54Z"/>
<path d="M111 75Q125 64 141 74Q148 79 146 92L142 175Q140 207 131 194Q123 182 126 138L126 101Q125 87 111 75Z"/>
<path d="M83 96Q126 88 170 76Q193 72 203 86L188 109Q240 98 248 113Q245 119 199 121L188 145Q195 152 186 155L110 171Q88 175 84 165Q122 161 163 148L169 123Q123 131 91 141Q75 143 67 133Q125 123 175 110L179 90Q149 98 101 108Q86 110 83 96Z"/>
<path fillRule="evenodd" d="M69 197Q96 200 187 183Q201 178 218 190Q224 194 213 205L198 229Q207 238 201 242L111 254Q102 278 98 263Q91 225 69 197M106 212Q151 203 186 200L179 231L110 244Z"/>
</g>
</g>
<g transform="translate(197 229) rotate(6)"><rect width="40" height="53" rx="4" fill="#b34f31"/><rect x="4" y="4" width="32" height="45" rx="2" stroke="#ffde9b" fill="none" strokeWidth="1.5"/><text x="20" y="22" fill="#ffe4ac" textAnchor="middle" fontFamily="KaiTi,serif" fontWeight="bold" fontSize="17">校<tspan x="20" dy="20">园</tspan></text></g>
</svg>
<rect x="24" y="66" width="552" height="536" rx="2" fill="none" stroke="#41664d" strokeWidth="2"/>
<g fill="#173e34" textAnchor="middle" fontWeight="bold"><text x="300" y="48" fontFamily="Georgia,serif" fontSize="18" letterSpacing="3" textLength="416" lengthAdjust="spacingAndGlyphs">{caption}</text>
<path d="M51 29l3 8 9 2-9 3-3 9-4-9-8-3 8-2zm498 0 3 8 9 2-9 3-3 9-4-9-8-3 8-2z"/>
<text x="277" y="643" fontFamily="STKaiti,KaiTi,serif" fontSize="23" letterSpacing="4">十五个地点 · 三十二格战场</text></g>
<rect width="600" height="680" filter="url(#entry-grain)" opacity=".13" style={{mixBlendMode:"multiply"}}/>
</svg>
<svg className="entry-piece" viewBox="0 0 130 160" aria-hidden="true"><defs>
<linearGradient id="entry-pawn"><stop stopColor="#7a2c1f"/><stop offset=".18" stopColor="#d04b29"/><stop offset=".38" stopColor="#f67546"/><stop offset=".58" stopColor="#cf4124"/><stop offset=".82" stopColor="#9a2c1c"/><stop offset="1" stopColor="#6b261d"/></linearGradient>
<radialGradient id="entry-head" cx=".35" cy=".24" r=".8"><stop stopColor="#ff9364"/><stop offset=".46" stopColor="#e2512c"/><stop offset=".8" stopColor="#99281d"/><stop offset="1" stopColor="#632319"/></radialGradient>
</defs>
<ellipse cx="65" cy="133" rx="53" ry="18" fill="#692d1b"/>
<path d="M13 122q2-9 8-12Q48 90 48 49h34q1 41 28 60 10 5 7 22c0 22-104 22-104 0z" fill="url(#entry-pawn)" stroke="#702719" strokeWidth="2"/>
<path d="M15 118c15 18 83 17 100-1" stroke="#792717" strokeWidth="3" fill="none"/>
<path d="M24 112q6 7 26 8M35 100Q50 82 52 68" fill="none" stroke="#ffb580" strokeWidth="4" opacity=".78" strokeLinecap="round"/>
<ellipse cx="65" cy="57" rx="26" ry="9" fill="url(#entry-pawn)" stroke="#8d2d1a" strokeWidth="2"/><circle cx="65" cy="33" r="29" fill="url(#entry-head)" stroke="#7d2f20" strokeWidth="2"/><ellipse cx="54" cy="18" rx="9" ry="5" fill="#ffcb96" transform="rotate(-38 54 18)" opacity=".8"/></svg>
<svg className="entry-die" viewBox="0 0 110 114" aria-hidden="true"><g strokeWidth="2" stroke="#96754c" strokeLinejoin="round"><path fill="#e8c58f" d="M6 26q0-8 8-9l70-8 19 12v64q-1 8-10 10l-45 13q-9 1-13-3L9 86q-3-2-3-8Z"/><path fill="#baa076" d="M44 47l56-25q3-1 3 5v58q-1 8-10 10l-45 13q-7 2-7-7v-47Z"/><path fill="#fff6de" d="M9 18Q10 15 18 14L67 3q6-1 11 2l21 13q9 6-1 10L49 46q-6 2-12-1L9 27q-6-4 0-9Z"/></g><g fill="#35382c"><ellipse cx="23" cy="21" rx="6.3" ry="4"/><ellipse cx="67" cy="10" rx="6.3" ry="4"/><ellipse cx="44" cy="37" rx="6.3" ry="4"/><ellipse cx="86" cy="23" rx="6.3" ry="4"/><ellipse cx="55" cy="24" rx="6.3" ry="4"/><ellipse cx="18" cy="45" rx="4.3" ry="6"/><ellipse cx="30" cy="83" rx="4.3" ry="6"/><ellipse cx="55" cy="85" rx="5.6" ry="7"/><ellipse cx="73" cy="67" rx="5.6" ry="7"/><ellipse cx="90" cy="49" rx="5.6" ry="7"/></g></svg>
</div>
 </>;
}
