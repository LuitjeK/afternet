import type { SVGProps } from "react";

const base = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
type P = SVGProps<SVGSVGElement>;

export const IconCommand = (p: P) => (<svg {...base} {...p}><path d="M4 5h16v14H4z" /><path d="m8 10 3 2-3 2M13 15h3" /></svg>);
export const IconPlanet = (p: P) => (<svg {...base} {...p}><circle cx="12" cy="12" r="6" /><path d="M3 15c2 2 16-3 18-8" /></svg>);
export const IconResearch = (p: P) => (<svg {...base} {...p}><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" /><path d="M7.5 15h9" /></svg>);
export const IconGalaxy = (p: P) => (<svg {...base} {...p}><circle cx="6" cy="7" r="1.6" /><circle cx="17" cy="5" r="1.6" /><circle cx="12" cy="13" r="1.6" /><circle cx="19" cy="17" r="1.6" /><circle cx="5" cy="18" r="1.6" /><path d="m7.3 8 3.5 3.8M13.4 12l2.6-5.6M13.4 14l4.2 2.3M10.6 14l-4.2 3" /></svg>);
export const IconExplore = (p: P) => (<svg {...base} {...p}><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></svg>);
export const IconComms = (p: P) => (<svg {...base} {...p}><path d="M4 5h16v11H9l-5 4z" /><path d="M8 10h8M8 13h5" /></svg>);
export const IconArchive = (p: P) => (<svg {...base} {...p}><path d="M4 4h16v4H4zM5 8v12h14V8M10 12h4" /></svg>);
export const IconProfile = (p: P) => (<svg {...base} {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>);
export const IconOrg = (p: P) => (<svg {...base} {...p}><path d="M12 3 4 7v6c0 4 3.5 7 8 8 4.5-1 8-4 8-8V7z" /><path d="M9 12h6" /></svg>);
export const IconMore = (p: P) => (<svg {...base} {...p}><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></svg>);
export const IconPlus = (p: P) => (<svg {...base} {...p}><path d="M12 5v14M5 12h14" /></svg>);
export const IconMinus = (p: P) => (<svg {...base} {...p}><path d="M5 12h14" /></svg>);
export const IconSignal = (p: P) => (<svg {...base} {...p}><path d="M5 12a7 7 0 0 1 14 0M8 12a4 4 0 0 1 8 0" /><circle cx="12" cy="12" r="1" /><path d="M12 13v8" /></svg>);
export const IconClose = (p: P) => (<svg {...base} {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>);
export const IconSend = (p: P) => (<svg {...base} {...p}><path d="M4 12 20 4l-6 16-3-7z" /></svg>);
export const IconCodex = (p: P) => (<svg {...base} {...p}><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11M9 8h6" /></svg>);
