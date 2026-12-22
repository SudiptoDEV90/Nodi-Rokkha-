export interface TeamMember {
  id: string;
  name: string;
  role: string;
  photoUrl?: string;
  bio?: string;
  githubUrl?: string;
  linkedinUrl?: string;
}

export const TEAM_INFO = {
  teamName: 'Team CloudFire',
  eventName: 'Hack for Humanity 2026',
  projectName: 'Nodi Rokkha (River Guard)',
  focusArea: 'Jamuna Riverbank Erosion Early Warning · Gaibandha, Bangladesh',
  description:
    'We are a student and developer team building practical, honest early-warning tools so riverside families, local volunteers, and officials can respond earlier when riverbank erosion threatens homes and farmland.',
} as const;

// Edit team member details, photos, and links in this single list.
export const TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'dev-1',
    name: 'Sudipto Mondal',
    role: 'Full-Stack Lead & Architecture',
    photoUrl: '/assets/aistudio/Sudipto_pp_e101cc69.png',
    githubUrl: 'https://github.com/SudiptoDEV90',
    linkedinUrl: 'https://www.linkedin.com/in/sudiptomondalcode/',
  },
  {
    id: 'dev-2',
    name: 'Md.Rafit',
    role: 'AI & Satellite Data Engineer',
    photoUrl: '/assets/aistudio/MD.Rafit__PP_c6f07811.png',
    githubUrl: 'https://github.com/rafittishanneo',
    linkedinUrl: 'https://www.linkedin.com/in/md-rafit-4a2203263/',
  },
  {
    id: 'dev-3',
    name: 'Sinthia Bizu',
    role: 'Community Research & Bangla Outreach',
    photoUrl: '/assets/aistudio/SInthia_PP_3502ebab.png',
    githubUrl: 'https://github.com/',
    linkedinUrl: 'https://linkedin.com/',
  },
];
