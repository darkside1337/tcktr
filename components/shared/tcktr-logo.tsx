import { useId } from "react";
import { clsx } from "cn";

export type LogoArrangement =
  "horizontal" | "symbol" | "stacked" | "wordmark" | "monogram";

export type LogoTreatment = "primary" | "reverse" | "mono" | "white";

const TREATMENTS: Record<LogoTreatment, { mark: string; wordmark: string }> = {
  primary: { mark: "#08BFA5", wordmark: "#0B1B35" },
  reverse: { mark: "#08BFA5", wordmark: "#FFFFFF" },
  mono: { mark: "#0B1B35", wordmark: "#0B1B35" },
  white: { mark: "#FFFFFF", wordmark: "#FFFFFF" },
};

export const VIEW_BOXES: Record<LogoArrangement, string> = {
  // The frame's lockup art: the same mark and wordmark, cropped to the frame's
  // 458x164 box so 84x30 and 61x22 keep the drawn proportions.
  horizontal: "26 2 458 164",
  symbol: "0 0 300 240",
  stacked: "0 0 300 250",
  wordmark: "0 0 240 140",
  monogram: "0 0 300 280",
};

const DEFAULT_WIDTHS: Record<LogoArrangement, number> = {
  horizontal: 320,
  symbol: 64,
  stacked: 160,
  wordmark: 220,
  monogram: 64,
};

const LOGO_NAMES: Record<LogoArrangement, string> = {
  horizontal: "Tcktr horizontal logo",
  symbol: "Tcktr symbol",
  stacked: "Tcktr stacked logo",
  wordmark: "Tcktr wordmark",
  monogram: "Tcktr monogram",
};

/* The speech bubble and its ticket counter-form are one even-odd path, so the
   ticket is cut out of the mark rather than painted a fixed colour. The two
   lines stay currentColor and sit inside the cut-out. */
const SPEECH_BUBBLE =
  "M118 8h84c36 0 62 26 62 62v76c0 36-26 62-62 62h-59l-28 25c-5 4-12 1-12-6v-19C61 201 38 177 38 146V70C38 34 64 8 100 8h18z";
const TICKET =
  "M78 82.5 184 51.5c7-2 14 2 16 9l5 17c-7 5-10 13-8 21 2 9 10 15 19 15l7 24c2 7-2 14-9 16L108 185c-7 2-14-2-16-9l-5-18c8-5 11-14 9-23-2-8-10-14-19-14l-7-24c-2-7 2-14 8-16z";
const TICKET_LINES = ["m112 112 61-18", "m120 137 61-18"] as const;

/* Inter 4, weight 750, optical size 32, converted to outlines. The same
   geometry is set at 104 px / -5 tracking and 62 px / -3 tracking. */
const WORDMARK_104 =
  "M2.184 -61.191V-75.664H64.391V-61.191H41.793V0H24.832V-61.191Z M78.84 1.219Q70.664 1.219 64.52 -2.311Q58.375 -5.84 54.947 -12.162Q51.52 -18.484 51.52 -26.762Q51.52 -35.09 54.947 -41.438Q58.375 -47.785 64.52 -51.314Q70.664 -54.844 78.84 -54.844Q84.273 -54.844 88.844 -53.244Q93.414 -51.645 96.816 -48.75Q100.219 -45.855 102.25 -41.869Q104.281 -37.883 104.586 -33.059H88.895Q88.641 -35.039 87.879 -36.664Q87.117 -38.289 85.848 -39.457Q84.578 -40.625 82.902 -41.26Q81.227 -41.895 79.094 -41.895Q75.59 -41.895 73.102 -40.041Q70.613 -38.188 69.268 -34.811Q67.922 -31.434 67.922 -26.762Q67.922 -22.191 69.268 -18.789Q70.613 -15.387 73.127 -13.559Q75.641 -11.73 79.094 -11.73Q81.227 -11.73 82.902 -12.365Q84.578 -13 85.797 -14.168Q87.016 -15.336 87.777 -17.012Q88.539 -18.688 88.844 -20.719H104.586Q104.383 -15.895 102.428 -11.908Q100.473 -7.922 97.045 -4.977Q93.617 -2.031 88.996 -0.406Q84.375 1.219 78.84 1.219Z M121.879 -14.676V-33.82H123.656L141.227 -53.625H160.066L136.148 -26.305H132.137ZM107.254 0V-75.664H123.504V0ZM142.242 0 126.246 -22.75 136.91 -34.074 161.031 0Z M192.695 -53.625V-40.98H156.234V-53.625ZM165.477 -68.25H181.676V-17.316Q181.676 -14.676 182.742 -13.66Q183.809 -12.645 186.805 -12.645Q188.074 -12.645 189.928 -12.645Q191.781 -12.645 192.695 -12.645V0Q191.324 0 188.709 0Q186.094 0 183.402 0Q174.109 0 169.793 -3.555Q165.477 -7.109 165.477 -14.676Z M194.957 0V-53.625H210.648V-44.332H210.801Q212.273 -49.309 215.396 -51.619Q218.52 -53.93 223.902 -53.93Q225.223 -53.93 226.365 -53.879Q227.508 -53.828 228.473 -53.777V-40.219Q227.609 -40.27 225.654 -40.346Q223.699 -40.422 221.77 -40.422Q218.723 -40.422 216.311 -39.025Q213.898 -37.629 212.553 -34.912Q211.207 -32.195 211.207 -28.234V0Z";

const WORDMARK_62 =
  "M1.302 -36.479V-45.107H38.387V-36.479H24.915V0H14.804V-36.479Z M46.981 0.727Q42.107 0.727 38.444 -1.377Q34.781 -3.481 32.738 -7.25Q30.694 -11.02 30.694 -15.954Q30.694 -20.919 32.738 -24.703Q34.781 -28.487 38.444 -30.591Q42.107 -32.695 46.981 -32.695Q50.221 -32.695 52.945 -31.742Q55.67 -30.788 57.698 -29.062Q59.727 -27.337 60.938 -24.96Q62.148 -22.584 62.33 -19.708H52.976Q52.824 -20.889 52.37 -21.857Q51.916 -22.826 51.159 -23.522Q50.402 -24.219 49.403 -24.597Q48.404 -24.976 47.133 -24.976Q45.044 -24.976 43.561 -23.871Q42.077 -22.766 41.275 -20.752Q40.473 -18.739 40.473 -15.954Q40.473 -13.229 41.275 -11.201Q42.077 -9.173 43.576 -8.083Q45.074 -6.993 47.133 -6.993Q48.404 -6.993 49.403 -7.372Q50.402 -7.75 51.129 -8.446Q51.855 -9.143 52.31 -10.142Q52.764 -11.141 52.945 -12.352H62.33Q62.209 -9.476 61.043 -7.099Q59.878 -4.723 57.834 -2.967Q55.791 -1.211 53.036 -0.242Q50.281 0.727 46.981 0.727Z M72.62 -8.749V-20.162H73.68L84.154 -31.969H95.386L81.127 -15.682H78.735ZM63.901 0V-45.107H73.589V0ZM84.76 0 75.224 -13.562 81.581 -20.313 95.961 0Z M114.818 -31.969V-24.431H93.082V-31.969ZM98.592 -40.688H108.249V-10.323Q108.249 -8.749 108.885 -8.144Q109.521 -7.538 111.307 -7.538Q112.063 -7.538 113.168 -7.538Q114.273 -7.538 114.818 -7.538V0Q114.001 0 112.442 0Q110.883 0 109.278 0Q103.738 0 101.165 -2.119Q98.592 -4.238 98.592 -8.749Z M116.147 0V-31.969H125.502V-26.429H125.593Q126.471 -29.396 128.333 -30.773Q130.194 -32.15 133.403 -32.15Q134.19 -32.15 134.872 -32.12Q135.553 -32.09 136.128 -32.06V-23.977Q135.613 -24.007 134.448 -24.052Q133.282 -24.098 132.132 -24.098Q130.315 -24.098 128.877 -23.265Q127.439 -22.433 126.637 -20.813Q125.835 -19.193 125.835 -16.832V0Z";

const MONOGRAM_PATHS = [
  "M44 42h212v48h-79v144h-54V90H44z",
  "M123 234h54l-33 27c-8 6-21 1-21-9z",
] as const;

function SymbolMark() {
  return (
    <g>
      <path
        d={`${SPEECH_BUBBLE} ${TICKET}`}
        fill="currentColor"
        fillRule="evenodd"
      />
      {TICKET_LINES.map((line) => (
        <path
          key={line}
          d={line}
          fill="none"
          stroke="currentColor"
          strokeWidth={9}
          strokeLinecap="round"
        />
      ))}
    </g>
  );
}

type TcktrLogoProps = {
  arrangement: LogoArrangement;
  treatment?: LogoTreatment;
  width?: number;
  className?: string;
  decorative?: boolean;
};

export function TcktrLogo({
  arrangement,
  treatment = "primary",
  width,
  className,
  decorative = false,
}: TcktrLogoProps) {
  const titleId = useId();
  const palette = TREATMENTS[treatment];
  const resolvedWidth = width ?? DEFAULT_WIDTHS[arrangement];
  const [, , viewWidth, viewHeight] = VIEW_BOXES[arrangement]
    .split(" ")
    .map(Number);
  const height = (resolvedWidth * viewHeight) / viewWidth;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      direction="ltr"
      viewBox={VIEW_BOXES[arrangement]}
      width={resolvedWidth}
      height={height}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-labelledby={decorative ? undefined : titleId}
      className={clsx("block", className)}
      style={{ color: palette.mark }}
    >
      {decorative ? null : (
        <title id={titleId}>{LOGO_NAMES[arrangement]}</title>
      )}

      {arrangement === "symbol" ? <SymbolMark /> : null}

      {arrangement === "monogram" ? (
        <g fill="currentColor">
          {MONOGRAM_PATHS.map((path) => (
            <path key={path} d={path} />
          ))}
        </g>
      ) : null}

      {arrangement === "horizontal" ? (
        <>
          <g transform="translate(0 0) scale(.78)">
            <SymbolMark />
          </g>
          <g transform="translate(250 145)">
            <path d={WORDMARK_104} fill={palette.wordmark} />
          </g>
        </>
      ) : null}

      {arrangement === "stacked" ? (
        <>
          <g transform="translate(52 0) scale(.68)">
            <SymbolMark />
          </g>
          <g transform="translate(81.285 225)">
            <path d={WORDMARK_62} fill={palette.wordmark} />
          </g>
        </>
      ) : null}

      {arrangement === "wordmark" ? (
        <g transform="translate(4 112)">
          <path d={WORDMARK_104} fill={palette.wordmark} />
        </g>
      ) : null}
    </svg>
  );
}
