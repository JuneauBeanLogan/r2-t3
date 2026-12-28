import { memo, useId } from "react";
import "./sky.css";

// The ridgelines stretch across every window. A separate square viewport
// keeps the moon round even on an exceptionally wide desktop.
const VIEW = "0 0 960 240";
const AURORA = "M-95 36C47 3 102 89 264 49S491 6 424 57C359 107 556 126 698 78S878 27 1040 54";
const DRAPE = AURORA + "V-120H-95Z";
const RIM = "M-75 52C125 -24 221 131 390 68S534 2 622 41C695 74 791 111 1029 20";

// Tiny, deterministic groups of stars and flakes share one path per layer.
function points(count: number, height: number, seed: number) {
  return Array.from({ length: count }, (_, i) => {
    const x = (i * 347 + i * i * seed) % 1020 - 30;
    const y = (i * seed + i * i * 11) % height;
    return "M" + x + " " + y + "v.2";
  }).join("");
}

const stars = points(86, 143, 37);
const snow = points(47, 241, 67);
const flurries = points(14, 241, 83);
// The far treeline recedes into the valley. Keep it a single silhouette,
// rather than a hundred separate elements at this scale.
const treeline = Array.from({ length: 47 }, (_, i) => {
  const x = 7 * i;
  const y = Math.round(130 + i * 0.95 + 4 * Math.sin(i / 3));
  const h = Math.round((0.5 + ((i * 7) % 19) / 23) * (24 - i * 0.38));
  return "L" + x + " " + y + "l3 -" + h + " 4 " + h;
}).join("");
const spruce = "M0 0L-4 16L-2 15L-9 29L-5 28L-13 42L-8 40L-17 57L-3 54V63H3V54L17 57L8 40L13 42L5 28L9 29L2 15L4 16Z";
const conifers = [
  [5, 62, 2.9], [51, 118, 1.65], [89, 145, 1.3], [124, 172, 1], [149, 153, 1.48],
  [177, 191, 0.78], [228, 194, 0.68], [254, 207, 0.72], [307, 218, 0.46],
  [683, 212, 0.6], [719, 217, 0.47], [770, 176, 1.18], [802, 164, 1.14], [834, 187, 0.96],
  [865, 126, 1.63], [905, 144, 1.33], [946, 76, 2.71],
] as const;

export const Sky = memo(function Sky({ daylight }: { daylight: boolean }) {
  const key = useId();
  const id = (name: string) => key + name;
  const paint = (name: string) => "url(#" + id(name) + ")";

  return (
    <svg className="office-sky" data-daylight={daylight} width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id("sky")} x2="0" y2="1">
          <stop stopColor={daylight ? "#4183c8" : "#0d1749"} />
          <stop offset=".43" stopColor={daylight ? "#9cd9ed" : "#235494"} />
          <stop offset=".7" stopColor={daylight ? "#ffcd9f" : "#70c9c7"} />
        </linearGradient>
        <radialGradient id={id("bloom")}>
          <stop stopColor={daylight ? "#fff6b0" : "#9ee6ff"} stopOpacity=".75" />
          <stop offset="1" stopColor={daylight ? "#ffe0a0" : "#70d6ff"} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id("water")} x2="0" y2="1">
          <stop stopColor={daylight ? "#ffe0ae" : "#80d8d2"} />
          <stop offset="1" stopColor={daylight ? "#3382b7" : "#183772"} />
        </linearGradient>
        <linearGradient id={id("ice")} x2=".3" y2="1">
          <stop stopColor={daylight ? "#fffbde" : "#cef4ff"} />
          <stop offset="1" stopColor={daylight ? "#ffc596" : "#70b9e4"} />
        </linearGradient>
        <linearGradient id={id("curtain")}>
          <stop stopColor="#6073ff" />
          <stop offset=".28" stopColor="#58eed7" />
          <stop offset=".48" stopColor="#93ffd5" />
          <stop offset=".66" stopColor="#43eab7" />
          <stop offset=".9" stopColor="#18b3c1" />
          <stop offset="1" stopColor="#7d80ee" />
        </linearGradient>
        <linearGradient id={id("mist")} x2="0" y2="1">
          <stop stopColor="#cbbaff" stopOpacity="0" />
          <stop offset=".65" stopColor="#6de6ff" stopOpacity=".33" />
          <stop offset="1" stopColor="#55ffbf" stopOpacity=".74" />
        </linearGradient>
        <linearGradient id={id("midnight")} x2="0" y2="1">
          <stop stopColor="#0b103d" stopOpacity=".6" />
          <stop offset="1" stopColor="#0c1d46" stopOpacity="0" />
        </linearGradient>
        <path id={id("forest")} d={"M0 179" + treeline + "L356 179Z"} fill="var(--pines)" />
        <path id={id("spruce")} d={spruce} />
      </defs>
      <svg width="100%" height="100%" viewBox={VIEW} preserveAspectRatio="none">
        <rect width="960" height="240" fill={paint("sky")} />
        {daylight ? (
          <>
            <g className="sky-clouds" fill="#fff2dd" opacity=".88">
              <path d="M-45 59L42 48L54 49L74 40L106 39L128 48L184 53L146 57ZM259 84L367 75L401 62L445 67L462 75L549 80Z" />
              <path d="M511 38L582 29L601 32L622 38ZM723 74L791 62L820 64L849 55L912 57L1004 36V69Z" />
            </g>
            <path className="sky-geese" d="M344 36q7 0 11 5q2-5 12-7M376 25q5 0 9 4q5-6 10-5M404 41q7 0 11 4q3-5 10-5" fill="none" stroke="#42688e" strokeWidth="2.2" />
          </>
        ) : (
          <>
            <g className="sky-veil" fill={paint("curtain")}>
              <path d={RIM} fill="none" stroke="#b47dff" strokeWidth="17" opacity=".19" />
              <path d={RIM + "V-100H-75Z"} fill={paint("mist")} opacity=".4" />
              {[0, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78, 91].map((offset) => (
                <path key={offset} d={DRAPE} transform={"translate(" + offset / 5 + " " + -offset + ")"} opacity={0.155 - offset / 600} />
              ))}
              <path d={AURORA} fill="none" stroke={paint("curtain")} strokeWidth="14" opacity=".19" />
              <path d={AURORA} fill="none" stroke={paint("curtain")} strokeWidth="3" opacity=".7" />
              <path d={AURORA} fill="none" stroke="#c9ffde" opacity=".65" />
            </g>
            <rect width="960" height="70" fill={paint("midnight")} />
            <g stroke="#fcffff" fill="none" strokeLinecap="round">
              <path d={stars} strokeWidth="2.3" opacity=".72" />
              <path d="M80 26v.1M106 32v.1M123 47v.1M142 53v.1M167 72v.1M184 51v.1M144 35v.1M245 14v.1" strokeWidth="3.4" />
              <path className="sky-spark" d="M289 65h9m-4.5-5v10M576 41h9m-4.5-5v10M857 22h11m-5.5-5v10M55 81h8m-4-5v10" strokeWidth="1.9" />
            </g>
          </>
        )}
        <g className="painted-light" fill="none" strokeLinecap="round" stroke="#85ffda">
          <path d={AURORA} pathLength="100" strokeWidth="25" opacity=".19" />
          <path d={AURORA} pathLength="100" strokeWidth="6" opacity=".85" />
          <path d={RIM} pathLength="100" stroke="#ffb1ec" strokeWidth="9" opacity=".42" />
        </g>
      </svg>
      <svg x="64%" y={daylight ? "6%" : "-3%"} width="16%" height="48%" viewBox="-60 -60 120 120">
        <circle r="60" fill={paint("bloom")} />
        {daylight
          ? <circle r="24" fill="#fff8d4" />
          : <path d="M4 -19A19.5 19.5 0 1 0 17 10A17.5 17.5 0 0 1 4 -19" fill="#fff9da" />}
      </svg>
      <svg width="100%" height="100%" viewBox={VIEW} preserveAspectRatio="none">
        <path fill="var(--distance)" d="M0 87L118 127L243 95L277 111L293 103L346 134L398 107L412 119L446 98L502 136L541 116L586 143L627 119L650 128L694 102L724 116L781 78L960 133V184H0Z" />
        <path fill="var(--mist)" d="M350 134L398 107L412 119L446 98L478 121L444 109L426 125L405 122L397 116ZM644 132L694 102L721 122L694 112L677 128L669 121Z" />
        <path fill="var(--range)" d="M0 127L47 93L71 104L103 84L128 100L147 78L166 74L195 47L209 53L237 82L249 81L287 114L315 97L356 131L391 142L458 179H0ZM524 174L622 133L672 148L716 118L734 120L762 99L780 102L822 68L846 83L858 82L897 113L924 98L960 110V181H524Z" />
        <path fill="var(--shade)" d="M0 128L47 93L34 117L72 104L36 139L102 84L115 114L142 99L147 78L166 74L195 47L185 87L175 92L164 122L204 105L172 156L274 122L254 157L323 135L308 161L392 180H0ZM534 175L622 133L608 159L729 122L679 169L762 99L765 143L822 68L811 132L837 114L855 125L869 107L919 148L960 111V188Z" />
        <path fill={paint("ice")} d="M67 108L103 84L127 100L108 96L106 106L99 96ZM122 107L147 78L166 74L195 47L209 53L237 82L249 81L287 114L250 94L256 105L209 76L230 110L193 72L188 97L176 91L158 110L164 90L152 85ZM281 117L315 97L347 124L316 108L322 121L309 110ZM685 140L716 118L734 120L762 99L780 102L822 68L846 83L858 82L897 113L854 94L842 103L825 84L836 118L813 94L795 118L800 100L773 121L760 109L742 130L718 125Z" />
        <path fill="var(--snow-shadow)" d="M122 107L147 78L166 74L195 47L184 77L188 97L176 91L158 110L164 90L152 85ZM195 47L209 53L237 82L204 61L209 76ZM685 140L716 118L734 120L762 99L760 109L742 130L718 125ZM780 102L822 68L813 94L795 118L800 100L773 121Z" />
        <path fill="var(--range)" d="M23 138L116 100L182 151L247 114L331 147L373 133L452 168L506 145L605 161L708 140L763 158L872 120L960 152V182H0Z" />
        <path fill="var(--foothills)" d="M0 88L67 128L178 158L225 145L351 171L447 163L508 170L562 155L690 142L761 165L865 119L960 101V191H0Z" />
        <rect y="173" width="960" height="67" fill={paint("water")} />
        <path fill="var(--mist)" opacity=".65" d="M364 179H500L460 182ZM306 197H412L386 200ZM483 189H540L509 191ZM580 205H732L666 208ZM423 217H611L522 221ZM458 226H515L491 229Z" />
        <path fill="var(--pines)" d="M0 155L151 148L207 166L283 160L357 171L433 176L359 183L184 189L0 184ZM960 124L803 144L722 159L653 157L521 173L597 178L730 176L856 189L960 182Z" />
        <use href={"#" + id("forest")} />
        <use href={"#" + id("forest")} transform="translate(960 -5) scale(-1 1)" />
        <path fill="var(--pines)" d="M533 176l21-13h27l20 13z" />
        <path fill="var(--cabin)" d="M548 161h35v14h-35zM587 167h18v8h-18zM567 144h6v10h-6z" />
        <path d="M570 142q5-6-5-9t-9-11" fill="none" stroke="#fff6de" strokeWidth="3" strokeLinecap="round" opacity=".6" />
        <path fill="var(--roof)" d="M539 164l13-13h25l13 13h-28l-9-8-9 8zM580 168l9-8h13l9 8z" />
        <path fill="#ffd07d" d="M551 164h5v7h-5zM566 166h4v5h-4zM575 166h4v5h-4zM591 169h4v4h-4zM600 169h3v4h-3z" />
        <path className="sky-glint" fill="#ffe095" d="M544 180h31l-21 3zM564 185h23l-17 3zM546 192h18l-9 2zM585 180h26l-11 3zM566 199h22l-12 2z" />
        <path fill="var(--foreground)" d="M0 164L104 180L249 187L350 202L251 209L463 236H0ZM960 141L884 170L751 185L618 192L730 198L714 205L621 224L539 239H960Z" />
        <g fill="var(--near)">
          <path d="M0 162L126 194L211 203L361 226L480 240H0ZM960 145L831 196L702 224L543 240H960Z" />
          {conifers.map(([x, y, scale]) => (
            <use key={x} href={"#" + id("spruce")} transform={"translate(" + x + " " + y + ") scale(" + scale + ")"} />
          ))}
        </g>
        {!daylight ? (
          <g fill="none" stroke="#ebfbff" strokeLinecap="round">
            <path className="sky-snow" d={snow} strokeWidth="2.1" opacity=".64" />
            <path className="sky-snow sky-near" d={flurries} strokeWidth="3.4" opacity=".84" />
          </g>
        ) : null}
      </svg>
    </svg>
  );
});
