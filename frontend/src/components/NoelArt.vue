<script setup lang="ts">
defineProps<{ compact?: boolean }>();
</script>

<template>
  <div class="noel-art" :class="{ 'is-compact': compact }" aria-hidden="true">
    <svg v-if="!compact" viewBox="0 0 560 124" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="noel-bell" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#F6DE9F" />
          <stop offset=".46" stop-color="#D7AB61" />
          <stop offset="1" stop-color="#A97435" />
        </linearGradient>
        <linearGradient id="noel-hat" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#BD4B3E" />
          <stop offset="1" stop-color="#8D2B27" />
        </linearGradient>
        <linearGradient id="noel-wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#F0C581" />
          <stop offset="1" stop-color="#C48346" />
        </linearGradient>
        <radialGradient id="noel-halo" cx=".5" cy=".45" r=".5">
          <stop offset="0" stop-color="#F8E3B9" stop-opacity=".75" />
          <stop offset="1" stop-color="#F8E3B9" stop-opacity="0" />
        </radialGradient>
      </defs>

      <!-- Warm candle-like halo and snowbank -->
      <ellipse cx="285" cy="68" rx="156" ry="62" fill="url(#noel-halo)" />
      <path d="M18 112 Q88 97 155 106 T279 104 T409 108 T547 104 L547 124 H18Z" fill="#EEE2D0" opacity=".82" />
      <path d="M38 118 Q120 110 201 115 M355 116 Q432 111 535 117" fill="none" stroke="#DBC9AF" stroke-width="1.2" stroke-linecap="round" />

      <!-- Hand-drawn bell garland -->
      <path d="M12 14 Q67 48 126 27 T238 20" fill="none" stroke="#AD854B" stroke-width="1.3" stroke-linecap="round" />
      <g fill="#35634E">
        <ellipse cx="26" cy="22" rx="8" ry="3.2" transform="rotate(34 26 22)" />
        <ellipse cx="34" cy="30" rx="7" ry="2.8" transform="rotate(64 34 30)" />
        <ellipse cx="113" cy="31" rx="7" ry="2.7" transform="rotate(-39 113 31)" />
        <ellipse cx="121" cy="23" rx="6" ry="2.5" transform="rotate(-10 121 23)" />
        <ellipse cx="172" cy="26" rx="6.8" ry="2.7" transform="rotate(24 172 26)" />
      </g>
      <g fill="#A6382E"><circle cx="26" cy="22" r="1.4" /><circle cx="113" cy="31" r="1.4" /><circle cx="172" cy="26" r="1.3" /></g>
      <g transform="translate(48 33) rotate(-12) scale(.82)">
        <path d="M6 0 C9 0 10 3 10 6 L11 15 C11 18 14 19 16 20 C17 21 16 22 14 22 H-2 C-4 22 -5 21 -4 20 C-2 19 1 18 1 15 L2 6 C2 3 3 0 6 0Z" fill="url(#noel-bell)" stroke="#8E622D" stroke-width=".8" />
        <path d="M5 6 Q2 12 3 18" fill="none" stroke="#FFF4CF" stroke-width="1.2" stroke-linecap="round" opacity=".8" />
        <circle cx="6" cy="24" r="2.7" fill="#95352D" />
        <path d="M6 0 C0 -7 -7 -5 -6 1 C-2 0 1 1 6 3 C11 0 14 -1 16 1 C17 -5 10 -7 6 0Z" fill="#A6382E" />
        <circle cx="6" cy="1" r="2.3" fill="#D7AB61" />
      </g>
      <g transform="translate(134 31) rotate(9) scale(.73)">
        <path d="M6 0 C9 0 10 3 10 6 L11 15 C11 18 14 19 16 20 C17 21 16 22 14 22 H-2 C-4 22 -5 21 -4 20 C-2 19 1 18 1 15 L2 6 C2 3 3 0 6 0Z" fill="url(#noel-bell)" stroke="#8E622D" stroke-width=".8" />
        <path d="M5 6 Q2 12 3 18" fill="none" stroke="#FFF4CF" stroke-width="1.2" stroke-linecap="round" opacity=".8" />
        <circle cx="6" cy="24" r="2.7" fill="#95352D" />
        <path d="M6 0 C0 -7 -7 -5 -6 1 C-2 0 1 1 6 3 C11 0 14 -1 16 1 C17 -5 10 -7 6 0Z" fill="#A6382E" />
        <circle cx="6" cy="1" r="2.3" fill="#D7AB61" />
      </g>
      <g transform="translate(223 19) rotate(-7) scale(.64)">
        <path d="M6 0 C9 0 10 3 10 6 L11 15 C11 18 14 19 16 20 C17 21 16 22 14 22 H-2 C-4 22 -5 21 -4 20 C-2 19 1 18 1 15 L2 6 C2 3 3 0 6 0Z" fill="url(#noel-bell)" stroke="#8E622D" stroke-width=".8" />
        <circle cx="6" cy="24" r="2.7" fill="#95352D" />
        <path d="M6 0 C0 -7 -7 -5 -6 1 C-2 0 1 1 6 3 C11 0 14 -1 16 1 C17 -5 10 -7 6 0Z" fill="#A6382E" />
        <circle cx="6" cy="1" r="2.3" fill="#D7AB61" />
      </g>

      <!-- Original chibi guitarist + purring studio cat -->
      <ellipse cx="286" cy="108" rx="43" ry="4" fill="#C8B69E" opacity=".55" />
      <g transform="translate(192 75)">
        <!-- curled tail and body -->
        <path d="M24 30 C39 29 42 17 34 13 C29 10 25 15 28 19" fill="none" stroke="#E9CFAB" stroke-width="5" stroke-linecap="round" />
        <ellipse cx="14" cy="30" rx="13" ry="10" fill="#F3E1C6" />
        <path d="M2 29 Q14 34 27 28 L27 32 Q14 38 2 32Z" fill="#A6382E" />
        <!-- head and ears -->
        <path d="M2 16 L3 4 L13 11Z" fill="#F7E7D0" />
        <path d="M15 11 L25 4 L26 19Z" fill="#F7E7D0" />
        <path d="M5 13 L5 8 L10 12Z" fill="#E9B3A0" />
        <path d="M18 12 L23 8 L23 15Z" fill="#E9B3A0" />
        <ellipse cx="14" cy="19" rx="11.5" ry="9.5" fill="#F8E9D3" />
        <path d="M8 19 Q10 16.5 12 19 M16 19 Q18 16.5 20 19" fill="none" stroke="#4D3A32" stroke-width="1.25" stroke-linecap="round" />
        <path d="M13 22 L15 22 L14 23.5Z" fill="#D58D7F" />
        <path d="M14 23.5 Q12 26 10 24.5 M14 23.5 Q16 26 18 24.5" fill="none" stroke="#7D5A4C" stroke-width=".9" stroke-linecap="round" />
        <path d="M5 21 L0 20 M5 24 L1 25 M23 21 L28 20 M23 24 L27 25" stroke="#B59B82" stroke-width=".8" stroke-linecap="round" />
      </g>

      <!-- Tree -->
      <ellipse cx="424" cy="111" rx="44" ry="4.5" fill="#C8B69E" opacity=".55" />
      <rect x="419" y="91" width="10" height="20" rx="2.5" fill="#866145" />
      <path d="M424 41 Q458 69 501 99 Q461 108 424 105 Q387 108 347 99 Q390 69 424 41Z" fill="#315B49" />
      <path d="M424 29 Q453 54 485 84 Q455 94 424 91 Q393 94 363 84 Q394 54 424 29Z" fill="#3D6C55" />
      <path d="M424 17 Q447 39 469 69 Q447 79 424 77 Q401 79 379 69 Q401 39 424 17Z" fill="#4A7D63" />
      <path d="M424 45 Q410 70 381 94 M424 48 Q441 72 470 94" fill="none" stroke="#709C82" stroke-width="1.3" stroke-linecap="round" opacity=".6" />
      <!-- star -->
      <path d="M424 4 L427.2 10.2 L434 11 L429 15.8 L430.3 22.6 L424 19.3 L417.7 22.6 L419 15.8 L414 11 L420.8 10.2Z" fill="#D2A14F" stroke="#A9752F" stroke-width=".7" />
      <circle cx="424" cy="13" r="1.3" fill="#FFF4D4" />
      <!-- ornaments + beaded garland -->
      <path d="M390 83 Q408 91 426 82 T464 85 M398 61 Q414 70 429 61 T453 64 M407 42 Q420 49 433 41" fill="none" stroke="#D7B675" stroke-width="1.1" stroke-dasharray="1 5" stroke-linecap="round" />
      <g stroke="#315B49" stroke-width=".5">
        <circle cx="381" cy="96" r="3.5" fill="#BC4C3E" /><circle cx="449" cy="99" r="3.8" fill="#D9AC5C" />
        <circle cx="405" cy="91" r="2.8" fill="#F4E4C5" /><circle cx="434" cy="93" r="3" fill="#BC4C3E" />
        <circle cx="464" cy="92" r="2.6" fill="#F4E4C5" /><circle cx="391" cy="82" r="2.8" fill="#D9AC5C" />
        <circle cx="426" cy="80" r="2.6" fill="#F4E4C5" /><circle cx="455" cy="79" r="2.5" fill="#BC4C3E" />
        <circle cx="405" cy="68" r="2.4" fill="#D9AC5C" /><circle cx="433" cy="71" r="2.2" fill="#F4E4C5" />
        <circle cx="411" cy="52" r="2.2" fill="#BC4C3E" /><circle cx="437" cy="52" r="2" fill="#D9AC5C" />
        <circle cx="424" cy="40" r="1.8" fill="#F4E4C5" />
      </g>
      <!-- Gifts -->
      <g>
        <rect x="351" y="101" width="25" height="14" rx="2" fill="#B44336" />
        <rect x="362" y="101" width="4" height="14" fill="#F7E6C8" /><rect x="351" y="106" width="25" height="3.2" fill="#F7E6C8" />
        <path d="M364 101 Q356 95 357 101 M364 101 Q372 95 371 101" fill="none" stroke="#F7E6C8" stroke-width="1.4" />
        <rect x="465" y="102" width="22" height="13" rx="2" fill="#3B6B54" />
        <rect x="474.5" y="102" width="3.5" height="13" fill="#E5BF74" /><rect x="465" y="106.5" width="22" height="3" fill="#E5BF74" />
        <path d="M476 102 Q470 97 470 102 M476 102 Q483 97 482 102" fill="none" stroke="#E5BF74" stroke-width="1.2" />
      </g>

      <!-- Chibi musician: winter coat, headphones, Santa hat, acoustic guitar -->
      <g>
        <!-- twin tails -->
        <path d="M263 50 C242 43 233 57 237 74 C240 86 251 86 257 78 C248 76 248 64 262 62Z" fill="#51332D" />
        <path d="M307 50 C329 44 338 59 332 76 C328 86 317 85 312 77 C321 75 320 63 307 62Z" fill="#51332D" />
        <path d="M244 57 Q237 65 242 75 M325 57 Q332 66 327 75" fill="none" stroke="#8B5D4A" stroke-width="1.2" stroke-linecap="round" />
        <circle cx="244" cy="65" r="2.6" fill="#DDB05E" /><circle cx="326" cy="66" r="2.6" fill="#DDB05E" />
        <!-- coat -->
        <path d="M264 80 C274 74 297 74 308 80 L315 103 C300 110 267 110 253 104Z" fill="#2E614D" />
        <path d="M255 100 Q283 107 313 101 L314 106 Q283 113 254 106Z" fill="#FAEEDB" />
        <path d="M272 82 L271 103 M299 82 L302 103" stroke="#224D3D" stroke-width="1.2" opacity=".8" />
        <circle cx="274" cy="90" r="1.6" fill="#DDB05E" /><circle cx="274" cy="97" r="1.6" fill="#DDB05E" />
        <!-- neck -->
        <rect x="279" y="72" width="12" height="10" rx="4" fill="#F0C5AA" />
        <!-- scarf -->
        <path d="M269 76 Q284 83 301 76 L303 83 Q285 91 268 83Z" fill="#DEB05F" />
        <path d="M298 82 Q312 88 318 100 Q309 102 304 94 L295 88Z" fill="#D09A47" />
        <!-- face -->
        <ellipse cx="285" cy="55" rx="25" ry="24" fill="#FBE0CC" />
        <path d="M260 51 C257 33 267 27 285 27 C304 27 314 38 311 55 C306 45 298 41 291 39 C284 44 275 42 269 39 C265 44 262 47 260 51Z" fill="#52332D" />
        <path d="M271 35 Q283 30 295 34" fill="none" stroke="#8B5D4A" stroke-width="2" stroke-linecap="round" />
        <path d="M261 49 Q258 58 262 69 M309 49 Q312 58 308 69" fill="none" stroke="#52332D" stroke-width="2.4" stroke-linecap="round" />
        <!-- hat -->
        <path d="M262 35 C266 20 279 10 298 13 C311 15 322 28 328 38 C306 30 284 30 262 35Z" fill="url(#noel-hat)" />
        <path d="M260 36 C281 29 307 31 329 38 C332 41 328 46 323 44 C303 36 282 36 264 43 C259 42 257 38 260 36Z" fill="#FFF9ED" />
        <path d="M267 35 Q294 30 321 39" fill="none" stroke="#DCCEB8" stroke-width=".9" stroke-linecap="round" />
        <circle cx="331" cy="40" r="6.2" fill="#FFF9ED" />
        <!-- headphones -->
        <rect x="253" y="52" width="9" height="14" rx="4.5" fill="#244D3E" />
        <rect x="308" y="52" width="9" height="14" rx="4.5" fill="#244D3E" />
        <rect x="255" y="56" width="5" height="6" rx="2.5" fill="#E0B15E" /><rect x="310" y="56" width="5" height="6" rx="2.5" fill="#E0B15E" />
        <!-- eyes -->
        <ellipse cx="275" cy="57.5" rx="4.2" ry="6" fill="#3D2824" />
        <ellipse cx="296.5" cy="57.5" rx="4.2" ry="6" fill="#3D2824" />
        <ellipse cx="275.6" cy="59.2" rx="2.9" ry="3.6" fill="#B6663D" />
        <ellipse cx="297.1" cy="59.2" rx="2.9" ry="3.6" fill="#B6663D" />
        <circle cx="273.8" cy="55" r="1.9" fill="#FFF9F0" /><circle cx="295.3" cy="55" r="1.9" fill="#FFF9F0" />
        <circle cx="277.2" cy="61" r=".9" fill="#FFE2C5" /><circle cx="298.7" cy="61" r=".9" fill="#FFE2C5" />
        <path d="M268 54 Q275 51 281 54 M291 54 Q298 51 305 54" fill="none" stroke="#704B40" stroke-width=".85" stroke-linecap="round" opacity=".8" />
        <ellipse cx="267" cy="65.5" rx="4.5" ry="2.1" fill="#EFA592" opacity=".62" />
        <ellipse cx="303" cy="65.5" rx="4.5" ry="2.1" fill="#EFA592" opacity=".62" />
        <path d="M282 67.5 Q285.7 71 289.5 67.5" fill="none" stroke="#974D40" stroke-width="1.25" stroke-linecap="round" />

        <!-- guitar stave, neck and sound hole -->
        <g transform="translate(294 96) rotate(-19)">
          <rect x="17" y="-3.5" width="58" height="7" rx="1.5" fill="#684633" />
          <rect x="72" y="-8.5" width="17" height="17" rx="3.5" fill="#5B3B2C" />
          <g fill="#E0B15E"><circle cx="77" cy="-9" r="1.5" /><circle cx="83" cy="-9" r="1.5" /><circle cx="77" cy="9" r="1.5" /><circle cx="83" cy="9" r="1.5" /></g>
          <ellipse cx="-3" cy="0" rx="26" ry="16.5" fill="url(#noel-wood)" stroke="#855329" stroke-width="1" />
          <ellipse cx="-3" cy="0" rx="23" ry="13.8" fill="none" stroke="#F6D5A5" stroke-width=".8" opacity=".8" />
          <circle cx="-5" cy="0" r="5.6" fill="#4B3027" />
          <circle cx="-5" cy="0" r="6.9" fill="none" stroke="#F0D29D" stroke-width="1" />
          <rect x="-17" y="-2.2" width="8" height="4.4" rx="1" fill="#4B3027" />
          <g stroke="#F9E8C7" stroke-width=".55" opacity=".95">
            <path d="M-14 -1.5 L78 -3.4 M-14 -.3 L78 -1.1 M-14 .8 L78 1.1 M-14 2 L78 3.4" />
          </g>
          <g fill="#F3D39D" opacity=".8"><circle cx="66" cy="-3" r=".9" /><circle cx="66" cy="-1" r=".9" /><circle cx="66" cy="1" r=".9" /><circle cx="66" cy="3" r=".9" /></g>
        </g>
        <!-- sleeves hugging the instrument -->
        <path d="M267 83 C253 88 252 98 263 102 L280 94 L276 88Z" fill="#38705A" />
        <path d="M303 84 C317 88 324 98 314 103 L296 95 L300 88Z" fill="#38705A" />
        <ellipse cx="279" cy="94" rx="4.4" ry="3.8" fill="#FBE0CC" />
        <ellipse cx="300" cy="92" rx="4.2" ry="3.6" fill="#FBE0CC" />
      </g>

      <!-- Snowflakes, twinkles, and a few drifting notes -->
      <g fill="#FFFBF2" stroke="#CDBFA9" stroke-width=".6">
        <circle cx="342" cy="18" r="1.8" /><circle cx="359" cy="33" r="1.2" /><circle cx="212" cy="34" r="1.6" />
        <circle cx="118" cy="61" r="1.3" /><circle cx="487" cy="31" r="1.8" /><circle cx="509" cy="62" r="1.3" />
        <circle cx="508" cy="14" r="1.5" /><circle cx="54" cy="78" r="1.2" /><circle cx="173" cy="67" r="1.1" />
      </g>
      <g fill="none" stroke="#B58A45" stroke-width="1.15" stroke-linecap="round">
        <path d="M147 52 l4 0 M149 50 l0 8 M152 55 l0 3 M156 52 l0 6 q0 3 -3 3" />
        <path d="M507 78 l3 0 M509 76 l0 7 M511 79 q3 -2 3 1 q0 2 -3 2" />
        <path d="M225 68 Q229 62 233 68 Q229 74 225 68 M233 70 l0 9" />
      </g>
      <g fill="#CF9E4A">
        <path d="M365 9 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5Z" />
        <path d="M496 65 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2Z" />
        <path d="M100 87 l1.3 3 3 1.3 -3 1.3 -1.3 3 -1.3 -3 -3 -1.3 3 -1.3Z" />
      </g>
      <g fill="#FFFCF6" opacity=".9"><circle cx="330" cy="22" r="1.1" /><circle cx="250" cy="48" r="1.1" /><circle cx="376" cy="31" r="1.1" /><circle cx="146" cy="75" r="1.1" /></g>
    </svg>

    <svg v-else viewBox="0 0 330 38" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="noel-mini-bell" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#F7E4AB" /><stop offset="1" stop-color="#B58340" />
        </linearGradient>
      </defs>
      <path d="M5 7 Q61 39 123 24 T227 18 T322 22" fill="none" stroke="#B0905F" stroke-width="1.15" stroke-linecap="round" />
      <path d="M7 13 Q42 36 79 27 M251 22 Q289 10 326 27" fill="none" stroke="#B0905F" stroke-width=".8" stroke-linecap="round" opacity=".55" />
      <g fill="#376550">
        <ellipse cx="24" cy="14" rx="7" ry="2.7" transform="rotate(31 24 14)" />
        <ellipse cx="32" cy="21" rx="6" ry="2.3" transform="rotate(60 32 21)" />
        <ellipse cx="89" cy="25" rx="6" ry="2.4" transform="rotate(-35 89 25)" />
        <ellipse cx="203" cy="18" rx="6.5" ry="2.5" transform="rotate(-20 203 18)" />
        <ellipse cx="294" cy="24" rx="6" ry="2.4" transform="rotate(39 294 24)" />
      </g>
      <g fill="#A6382E"><circle cx="24" cy="14" r="1.2" /><circle cx="89" cy="25" r="1.2" /><circle cx="203" cy="18" r="1.2" /><circle cx="294" cy="24" r="1.2" /></g>
      <g transform="translate(49 18) rotate(-9) scale(.68)">
        <path d="M6 0 C9 0 10 3 10 6 L11 15 C11 18 14 19 16 20 C17 21 16 22 14 22 H-2 C-4 22 -5 21 -4 20 C-2 19 1 18 1 15 L2 6 C2 3 3 0 6 0Z" fill="url(#noel-mini-bell)" stroke="#8E622D" stroke-width=".8" />
        <path d="M5 6 Q2 12 3 18" fill="none" stroke="#FFF4CF" stroke-width="1.2" stroke-linecap="round" opacity=".8" />
        <circle cx="6" cy="24" r="2.7" fill="#95352D" />
        <path d="M6 0 C0 -7 -7 -5 -6 1 C-2 0 1 1 6 3 C11 0 14 -1 16 1 C17 -5 10 -7 6 0Z" fill="#A6382E" /><circle cx="6" cy="1" r="2.3" fill="#D7AB61" />
      </g>
      <g transform="translate(139 23) rotate(12) scale(.63)">
        <path d="M6 0 C9 0 10 3 10 6 L11 15 C11 18 14 19 16 20 C17 21 16 22 14 22 H-2 C-4 22 -5 21 -4 20 C-2 19 1 18 1 15 L2 6 C2 3 3 0 6 0Z" fill="url(#noel-mini-bell)" stroke="#8E622D" stroke-width=".8" />
        <circle cx="6" cy="24" r="2.7" fill="#95352D" />
        <path d="M6 0 C0 -7 -7 -5 -6 1 C-2 0 1 1 6 3 C11 0 14 -1 16 1 C17 -5 10 -7 6 0Z" fill="#A6382E" /><circle cx="6" cy="1" r="2.3" fill="#D7AB61" />
      </g>
      <g transform="translate(248 20) rotate(-8) scale(.64)">
        <path d="M6 0 C9 0 10 3 10 6 L11 15 C11 18 14 19 16 20 C17 21 16 22 14 22 H-2 C-4 22 -5 21 -4 20 C-2 19 1 18 1 15 L2 6 C2 3 3 0 6 0Z" fill="url(#noel-mini-bell)" stroke="#8E622D" stroke-width=".8" />
        <circle cx="6" cy="24" r="2.7" fill="#95352D" />
        <path d="M6 0 C0 -7 -7 -5 -6 1 C-2 0 1 1 6 3 C11 0 14 -1 16 1 C17 -5 10 -7 6 0Z" fill="#A6382E" /><circle cx="6" cy="1" r="2.3" fill="#D7AB61" />
      </g>
      <g fill="#D1A14F">
        <path d="M180 7 l1.2 2.7 2.7 1.2 -2.7 1.2 -1.2 2.7 -1.2 -2.7 -2.7 -1.2 2.7 -1.2Z" />
        <path d="M315 8 l1 2.2 2.2 1 -2.2 1 -1 2.2 -1 -2.2 -2.2 -1 2.2 -1Z" />
      </g>
      <g fill="#FFFDF7" stroke="#CDBFA9" stroke-width=".5"><circle cx="112" cy="7" r="1.5" /><circle cx="265" cy="7" r="1.4" /><circle cx="188" cy="30" r="1.1" /></g>
    </svg>
  </div>
</template>

<style scoped>
.noel-art { display: block; line-height: 0; pointer-events: none; user-select: none; }
.noel-art svg { display: block; width: 100%; height: 100%; overflow: visible; }
</style>
