export const COVER_PRESETS = {
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    gradient: 'linear-gradient(125deg, #064e3b 0%, #047857 52%, #0d9488 100%)',
    swatch: '#047857',
  },
  forest: {
    id: 'forest',
    label: 'Forest',
    gradient: 'linear-gradient(125deg, #052e16 0%, #14532d 55%, #166534 100%)',
    swatch: '#14532d',
  },
  teal: {
    id: 'teal',
    label: 'Ocean Teal',
    gradient: 'linear-gradient(125deg, #134e4a 0%, #0f766e 52%, #0284c7 100%)',
    swatch: '#0f766e',
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight Slate',
    gradient: 'linear-gradient(125deg, #0f172a 0%, #1e293b 55%, #065f46 100%)',
    swatch: '#1e293b',
  },
  sage: {
    id: 'sage',
    label: 'Calm Sage',
    gradient: 'linear-gradient(125deg, #1b4332 0%, #2d6a4f 55%, #40916c 100%)',
    swatch: '#2d6a4f',
  },
};

export const ROLES = [
  'Student',
  'Teacher',
  'Trainer',
  'Mentor',
  'Working Professional',
  'Other',
];

export const EXPERIENCE_LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

export const PREPARATION_OPTIONS = [
  'B.Tech',
  'MCA',
  'UPSC',
  'SSC',
  'Banking',
  'GATE',
  'Placement Preparation',
  'Programming',
  'Other',
];

export const SUGGESTED_SKILLS = [
  'Data Structures',
  'Algorithms',
  'JavaScript',
  'React',
  'Python',
  'Java',
  'C++',
  'SQL',
  'DBMS',
  'Operating Systems',
  'Computer Networks',
  'Quantitative Aptitude',
  'Reasoning',
  'System Design',
];

export const getInitials = (name) => {
  if (!name || typeof name !== 'string') return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export const getCoverGradient = (presetId) =>
  (COVER_PRESETS[presetId] || COVER_PRESETS.emerald).gradient;
