import { useState, useEffect, useMemo, useCallback, lazy, Suspense, memo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { userApi } from '../services/auth.api';
import { ButtonLoader } from '../components/common/Loader';
import { UserAvatar } from '../components/common/UserAvatar';
import {
  COVER_PRESETS,
  ROLES,
  EXPERIENCE_LEVELS,
  PREPARATION_OPTIONS,
  SUGGESTED_SKILLS,
  getCoverGradient,
} from '../constants/profile';
import {
  User,
  Calendar,
  Briefcase,
  GraduationCap,
  Building,
  Save,
  Edit3,
  X,
  Mail,
  Phone,
  Award,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  ShieldCheck,
  Plus,
  Video,
  ClipboardList,
  LayoutDashboard,
  Camera,
  Palette,
  MapPin,
  Sparkles,
  Link2,
  Globe,
  Github,
  Linkedin,
  ExternalLink,
  BookOpen,
} from 'lucide-react';

// Lazy-loaded so the initial Profile bundle stays tiny and fast
const AvatarCropModal = lazy(() =>
  import('../components/profile/AvatarCropModal').then((m) => ({ default: m.AvatarCropModal }))
);

const MAX_SKILLS = 15;
const MAX_BIO = 600;
const MAX_HEADLINE = 120;

const formatDate = (dateStr, short = false) => {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleDateString([], {
      year: 'numeric',
      month: short ? 'short' : 'long',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
};

const isValidHttpUrl = (raw) => {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const extractConfirmedUser = (response) => {
  const payload = response?.data;
  if (!payload?.success || !payload?.data?.user) {
    throw new Error(payload?.message || 'Server did not confirm the profile update.');
  }
  return payload.data.user;
};

const getExperienceBadgeClass = (level) => {
  if (level === 'Advanced') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60';
  }
  if (level === 'Intermediate') {
    return 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/60';
  }
  return 'bg-surface-100 text-text-secondary border-border-color dark:bg-surface-800 dark:text-text-secondary';
};

const DetailItem = memo(({ icon: Icon, label, value, placeholder, fieldId, badge, action, onAdd }) => (
  <div className="flex items-start gap-3.5 py-3.5 border-b border-border-color last:border-b-0">
    <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/50 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5">
      <Icon size={16} />
    </div>
    <div className="min-w-0 flex-1">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
        {label}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {value ? (
          badge ? (
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge}`}>
              {value}
            </span>
          ) : (
            <p className="text-sm font-semibold text-text-primary break-words">{value}</p>
          )
        ) : (
          <button
            type="button"
            onClick={() => onAdd(fieldId)}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            <Plus size={12} />
            <span>{placeholder || 'Add details'}</span>
          </button>
        )}
        {action}
      </div>
    </div>
  </div>
));
DetailItem.displayName = 'DetailItem';

export const Profile = () => {
  const { user, updateUser } = useAuth();
  const { success, error } = useToast();

  // Main form edit mode
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [focusField, setFocusField] = useState(null);

  // LinkedIn-style quick modals & inline section editors
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [coverMenuOpen, setCoverMenuOpen] = useState(false);
  const [coverSaving, setCoverSaving] = useState(false);

  useEffect(() => {
    if (!coverMenuOpen) return undefined;
    const handleClickOutside = (e) => {
      if (!e.target.closest?.('[data-cover-picker]')) {
        setCoverMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setCoverMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [coverMenuOpen]);

  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [bioSaving, setBioSaving] = useState(false);

  const [editingSkills, setEditingSkills] = useState(false);
  const [skillsDraft, setSkillsDraft] = useState([]);
  const [skillInput, setSkillInput] = useState('');
  const [skillsSaving, setSkillsSaving] = useState(false);

  const [editingLinks, setEditingLinks] = useState(false);
  const [linksDraft, setLinksDraft] = useState({ github: '', linkedin: '', website: '' });
  const [linksSaving, setLinksSaving] = useState(false);

  const [emailCopied, setEmailCopied] = useState(false);

  const [formData, setFormData] = useState({
    name: user?.name || '',
    headline: user?.headline || '',
    location: user?.location || '',
    age: user?.age || '',
    role: user?.role || 'Student',
    mobile: user?.mobile || '',
    studyOrPreparation: user?.studyOrPreparation || '',
    institution: user?.institution || '',
    experienceLevel: user?.experienceLevel || 'Beginner',
  });

  useEffect(() => {
    if (user) {
      setFormData({
        name: user.name || '',
        headline: user.headline || '',
        location: user.location || '',
        age: user.age || '',
        role: user.role || 'Student',
        mobile: user.mobile || '',
        studyOrPreparation: user.studyOrPreparation || '',
        institution: user.institution || '',
        experienceLevel: user.experienceLevel || 'Beginner',
      });
    }
  }, [user]);

  useEffect(() => {
    if (isEditing && focusField) {
      const timer = setTimeout(() => {
        const el = document.getElementById(focusField);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
        setFocusField(null);
      }, 50);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isEditing, focusField]);

  const startEditingField = useCallback((fieldId = null) => {
    if (fieldId === 'avatar') {
      setAvatarModalOpen(true);
      return;
    }
    if (fieldId === 'bio') {
      setBioDraft(user?.bio || '');
      setEditingBio(true);
      setTimeout(() => document.getElementById('bio-editor')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 40);
      return;
    }
    if (fieldId === 'skills') {
      setSkillsDraft(Array.isArray(user?.skills) ? user.skills : []);
      setSkillInput('');
      setEditingSkills(true);
      setTimeout(() => document.getElementById('skills-editor')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 40);
      return;
    }
    if (fieldId === 'socialLinks') {
      setLinksDraft({
        github: user?.socialLinks?.github || '',
        linkedin: user?.socialLinks?.linkedin || '',
        website: user?.socialLinks?.website || '',
      });
      setEditingLinks(true);
      setTimeout(() => document.getElementById('links-editor')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 40);
      return;
    }
    setFocusField(fieldId);
    setIsEditing(true);
  }, [user]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleCancel = () => {
    if (user) {
      setFormData({
        name: user.name || '',
        headline: user.headline || '',
        location: user.location || '',
        age: user.age || '',
        role: user.role || 'Student',
        mobile: user.mobile || '',
        studyOrPreparation: user.studyOrPreparation || '',
        institution: user.institution || '',
        experienceLevel: user.experienceLevel || 'Beginner',
      });
    }
    setIsEditing(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const trimmedName = formData.name.trim();
    if (!trimmedName) {
      error('Full Name is required.');
      return;
    }

    const parsedAge = parseInt(formData.age, 10);
    if (isNaN(parsedAge) || parsedAge < 10 || parsedAge > 120) {
      error('Please enter a valid age between 10 and 120.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name: trimmedName,
        headline: formData.headline.trim(),
        location: formData.location.trim(),
        age: parsedAge,
        role: formData.role,
        mobile: formData.mobile.trim(),
        studyOrPreparation: formData.studyOrPreparation.trim(),
        institution: formData.institution.trim(),
        experienceLevel: formData.experienceLevel,
      };

      const res = await userApi.updateProfile(payload);
      const confirmedUser = extractConfirmedUser(res);
      updateUser(confirmedUser);
      setIsEditing(false);
      success('Profile updated successfully!');
    } catch (err) {
      error(err.response?.data?.message || 'Failed to update profile. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Profile photo save / remove — only confirms success after backend confirms DB save
  const handleSaveAvatar = async (dataUrl) => {
    setAvatarSaving(true);
    try {
      const res = await userApi.updateProfile({ avatar: dataUrl });
      const confirmedUser = extractConfirmedUser(res);
      updateUser(confirmedUser);
      setAvatarModalOpen(false);
      success('Profile photo updated!');
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to save profile photo.';
      error(msg);
      throw err;
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarSaving(true);
    try {
      const res = await userApi.updateProfile({ avatar: '' });
      const confirmedUser = extractConfirmedUser(res);
      updateUser(confirmedUser);
      setAvatarModalOpen(false);
      success('Profile photo removed.');
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to remove profile photo.';
      error(msg);
      throw err;
    } finally {
      setAvatarSaving(false);
    }
  };

  // Cover preset switch — waits for backend confirmation before updating UI & showing toast
  const handleSelectCover = async (presetId) => {
    const previous = user?.coverPreset || 'emerald';
    if (presetId === previous) {
      setCoverMenuOpen(false);
      return;
    }
    setCoverMenuOpen(false);
    setCoverSaving(true);
    try {
      const res = await userApi.updateProfile({ coverPreset: presetId });
      const confirmedUser = extractConfirmedUser(res);
      updateUser(confirmedUser);
      success('Cover theme updated!');
    } catch (err) {
      error(err.response?.data?.message || err.message || 'Could not update cover theme.');
    } finally {
      setCoverSaving(false);
    }
  };

  // Bio inline editor
  const handleSaveBio = async () => {
    setBioSaving(true);
    try {
      const res = await userApi.updateProfile({ bio: bioDraft.trim() });
      const confirmedUser = extractConfirmedUser(res);
      updateUser(confirmedUser);
      setEditingBio(false);
      success('About section updated!');
    } catch (err) {
      error(err.response?.data?.message || err.message || 'Failed to update About section.');
    } finally {
      setBioSaving(false);
    }
  };

  // Skills inline editor
  const addSkillTag = (rawTag) => {
    const tag = String(rawTag || '').trim().replace(/\s+/g, ' ');
    if (!tag) return;
    if (tag.length > 32) {
      error('Each skill must be 32 characters or fewer.');
      return;
    }
    if (skillsDraft.length >= MAX_SKILLS) {
      error(`You can add up to ${MAX_SKILLS} skills.`);
      return;
    }
    if (skillsDraft.some((s) => s.toLowerCase() === tag.toLowerCase())) {
      setSkillInput('');
      return;
    }
    setSkillsDraft((prev) => [...prev, tag]);
    setSkillInput('');
  };

  const removeSkillTag = (tagToRemove) => {
    setSkillsDraft((prev) => prev.filter((s) => s !== tagToRemove));
  };

  const handleSaveSkills = async () => {
    setSkillsSaving(true);
    try {
      const res = await userApi.updateProfile({ skills: skillsDraft });
      const confirmedUser = extractConfirmedUser(res);
      updateUser(confirmedUser);
      setEditingSkills(false);
      success('Skills updated!');
    } catch (err) {
      error(err.response?.data?.message || err.message || 'Failed to update skills.');
    } finally {
      setSkillsSaving(false);
    }
  };

  // Social links inline editor
  const handleSaveLinks = async (e) => {
    e.preventDefault();
    const payload = {
      github: linksDraft.github.trim(),
      linkedin: linksDraft.linkedin.trim(),
      website: linksDraft.website.trim(),
    };
    if (!isValidHttpUrl(payload.github)) {
      error('GitHub URL must start with http:// or https://');
      return;
    }
    if (!isValidHttpUrl(payload.linkedin)) {
      error('LinkedIn URL must start with http:// or https://');
      return;
    }
    if (!isValidHttpUrl(payload.website)) {
      error('Website URL must start with http:// or https://');
      return;
    }

    setLinksSaving(true);
    try {
      const res = await userApi.updateProfile({ socialLinks: payload });
      const confirmedUser = extractConfirmedUser(res);
      updateUser(confirmedUser);
      setEditingLinks(false);
      success('Social links updated!');
    } catch (err) {
      error(err.response?.data?.message || err.message || 'Please enter valid URLs starting with https://');
    } finally {
      setLinksSaving(false);
    }
  };

  const handleCopyEmail = async () => {
    if (!user?.email) return;
    try {
      await navigator.clipboard.writeText(user.email);
      setEmailCopied(true);
      success('Email address copied!');
      setTimeout(() => setEmailCopied(false), 1800);
    } catch {
      error('Could not copy email address.');
    }
  };

  const displayName =
    user?.name?.trim() ||
    user?.username?.trim() ||
    (user?.email ? user.email.split('@')[0] : '') ||
    'StudyHub User';

  const skills = Array.isArray(user?.skills) ? user.skills : [];
  const socialLinks = user?.socialLinks || {};
  const hasAnySocialLink = Boolean(socialLinks.github || socialLinks.linkedin || socialLinks.website);

  const completion = useMemo(() => {
    const checks = [
      { id: 'avatar', label: 'Photo', filled: Boolean(user?.avatar) },
      { id: 'headline', label: 'Headline', filled: Boolean(user?.headline?.trim()) },
      { id: 'bio', label: 'About', filled: Boolean(user?.bio?.trim()) },
      { id: 'skills', label: 'Skills', filled: skills.length > 0 },
      { id: 'mobile', label: 'Mobile', filled: Boolean(user?.mobile?.trim()) },
      { id: 'studyOrPreparation', label: 'Study Field', filled: Boolean(user?.studyOrPreparation?.trim()) },
      { id: 'institution', label: 'Institution', filled: Boolean(user?.institution?.trim()) },
      { id: 'location', label: 'Location', filled: Boolean(user?.location?.trim()) },
    ];
    const done = checks.filter((c) => c.filled).length;
    const missing = checks.filter((c) => !c.filled);
    return {
      percent: Math.round((done / checks.length) * 100),
      done,
      total: checks.length,
      missing,
    };
  }, [user, skills.length]);

  const shortAccountId = user?._id ? `SH-${String(user._id).slice(-6).toUpperCase()}` : '—';
  const coverGradient = getCoverGradient(user?.coverPreset);

  return (
    <div className="profile-canvas flex-1 w-full max-w-none px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-10 space-y-5 transition-colors">
      {/* ==================== HERO IDENTITY CARD (GFG Style Header) ==================== */}
      <section className="profile-card reading-surface p-0 overflow-visible rounded-2xl border border-border-color shadow-sm">
        {/* Unified Cover Banner with Avatar Left + Name Immediately Right (Anchored Bottom-Left) */}
        <div
          className="w-full relative rounded-t-2xl px-5 sm:px-8 pt-16 sm:pt-20 pb-4 sm:pb-5 transition-all duration-300"
          style={{ background: coverGradient }}
        >
          <div
            className="absolute inset-0 rounded-t-2xl overflow-hidden pointer-events-none opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(circle at 18% 35%, #ffffff 0%, transparent 45%), radial-gradient(circle at 85% 70%, #a7f3d0 0%, transparent 42%)',
            }}
          />

          {/* Top-right Controls: Edit Cover + Member Badge + ID */}
          <div className="absolute right-3 sm:right-5 top-3 flex items-center gap-2 z-10" data-cover-picker>
            {isEditing && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white text-emerald-900 text-[11px] font-semibold shadow-xs">
                <Edit3 size={11} />
                <span>Editing</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setCoverMenuOpen((v) => !v)}
              disabled={coverSaving}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/25 hover:bg-black/40 backdrop-blur-sm border border-white/20 text-[11px] font-semibold text-white transition cursor-pointer disabled:opacity-60"
              title="Change cover banner theme"
              aria-label="Change cover theme"
            >
              {coverSaving ? <ButtonLoader /> : <Palette size={12} />}
              <span className="hidden sm:inline">Cover</span>
            </button>
          </div>

          {/* Cover Theme Swatch Popover */}
          {coverMenuOpen && (
            <div
              data-cover-picker
              className="absolute right-3 sm:right-5 top-12 z-30 p-3 rounded-xl bg-white dark:bg-[#1c1c1c] border border-border-color shadow-xl flex flex-col gap-2 min-w-[210px]"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  Banner Theme
                </span>
                <button
                  type="button"
                  onClick={() => setCoverMenuOpen(false)}
                  className="text-text-tertiary hover:text-text-primary cursor-pointer"
                  aria-label="Close banner picker"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="flex items-center gap-2">
                {Object.values(COVER_PRESETS).map((preset) => {
                  const active = (user?.coverPreset || 'emerald') === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectCover(preset.id)}
                      title={preset.label}
                      aria-label={`Select ${preset.label} banner`}
                      className={`w-8 h-8 rounded-lg border-2 transition cursor-pointer flex items-center justify-center ${
                        active
                          ? 'border-emerald-500 ring-2 ring-emerald-500/30 scale-105'
                          : 'border-white/70 dark:border-surface-700 hover:scale-105'
                      }`}
                      style={{ background: preset.gradient }}
                    >
                      {active && <Check size={14} className="text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {/* Avatar Left + Name / Subtitle / Meta Directly Right (GFG Layout, Bottom-Left) */}
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
            <div className="flex items-center gap-4 sm:gap-6 min-w-0">
              {/* Circular Avatar with Camera Badge at Bottom-Right */}
              <div className="relative group shrink-0">
                <button
                  type="button"
                  onClick={() => setAvatarModalOpen(true)}
                  className="relative block rounded-full focus:outline-none focus:ring-2 focus:ring-white/80 focus:ring-offset-2 focus:ring-offset-emerald-900 cursor-pointer"
                  title={user?.avatar ? 'Change or crop profile photo' : 'Add profile photo'}
                  aria-label={user?.avatar ? 'Change profile photo' : 'Add profile photo'}
                >
                  <UserAvatar
                    src={user?.avatar}
                    name={displayName}
                    className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-emerald-950/70 border-[3px] border-white/85 shadow-lg"
                    textClassName="text-white font-bold text-3xl sm:text-4xl tracking-tight"
                  />
                  <span className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[10px] font-semibold gap-0.5 pointer-events-none">
                    <Camera size={17} />
                    <span>{user?.avatar ? 'Edit Photo' : 'Add Photo'}</span>
                  </span>
                </button>

                {/* Camera Action Badge */}
                <button
                  type="button"
                  onClick={() => setAvatarModalOpen(true)}
                  className="absolute bottom-0.5 right-0.5 w-8 h-8 rounded-full bg-neutral-900 hover:bg-neutral-800 text-white border-2 border-white/90 shadow-md flex items-center justify-center transition cursor-pointer"
                  title="Update profile photo"
                  aria-label="Update profile photo"
                >
                  <Camera size={14} />
                </button>
              </div>

              {/* Immediately Right of Avatar: Name → Institution/Headline → Compact Meta */}
              <div className="min-w-0 space-y-1">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white break-words leading-tight">
                  {displayName}
                </h1>

                {user?.institution || user?.headline ? (
                  <p className="text-sm sm:text-[15px] font-normal text-emerald-50/95 truncate max-w-2xl">
                    {user?.institution || user?.headline}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => startEditingField('headline')}
                    className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-emerald-100/90 hover:text-white hover:underline cursor-pointer"
                  >
                    <Plus size={13} />
                    <span>Add headline or institution</span>
                  </button>
                )}

                <div className="pt-0.5 flex flex-col gap-0.5 text-xs sm:text-sm font-medium text-emerald-200">
                  {user?.location && <span>{user.location}</span>}
                  <span>{user?.role || 'Member'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Highlights Strip + Edit Profile Centered on Right */}
        <div className="px-5 sm:px-8 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8 flex-1">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                Experience Level
              </p>
              <p className="mt-1 text-sm font-bold text-text-primary">
                {user?.experienceLevel || 'Beginner'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                Academic Focus
              </p>
              <p className="mt-1 text-sm font-bold text-text-primary truncate">
                {user?.studyOrPreparation || 'Not set'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                Skills Added
              </p>
              <p className="mt-1 text-sm font-bold text-text-primary">
                {skills.length > 0 ? skills.length : 'None yet'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                Member Since
              </p>
              <p className="mt-1 text-sm font-bold text-text-primary">
                {formatDate(user?.createdAt, true)}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-border-color">
            {!isEditing ? (
              <button
                type="button"
                onClick={() => startEditingField('name')}
                className="btn btn-primary btn-sm px-4 flex items-center gap-1.5"
              >
                <Edit3 size={14} />
                <span>Edit Profile</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCancel}
                disabled={loading}
                className="btn btn-secondary btn-sm px-4 flex items-center gap-1.5"
              >
                <X size={14} />
                <span>Cancel Editing</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ==================== MAIN CONTENT GRID ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar */}
        <aside className="space-y-5 lg:col-span-4 xl:col-span-3">
          {/* Profile Strength Card */}
          <div className="profile-card reading-surface rounded-xl p-5 border border-border-color shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-text-primary">
                Profile Strength
              </h2>
              <span className="text-xs font-bold font-mono text-emerald-700 dark:text-emerald-400">
                {completion.percent}%
              </span>
            </div>

            <div className="mt-3 h-2 w-full rounded-full bg-surface-100 dark:bg-surface-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                style={{ width: `${completion.percent}%` }}
              />
            </div>

            <p className="mt-2.5 text-xs text-text-secondary">
              {completion.missing.length === 0
                ? 'All-Star profile! Your StudyHub page is complete.'
                : `${completion.done} of ${completion.total} details completed. Tap to finish quickly:`}
            </p>

            {completion.missing.length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {completion.missing.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => startEditingField(item.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
                  >
                    <Plus size={11} />
                    <span>Add {item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Social & Portfolio Links Card */}
          <div id="links-editor" className="profile-card reading-surface rounded-xl p-5 border border-border-color shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-text-primary flex items-center gap-1.5">
                <Link2 size={15} className="text-emerald-700 dark:text-emerald-400" />
                <span>Social & Portfolio</span>
              </h2>
              {!editingLinks && (
                <button
                  type="button"
                  onClick={() => startEditingField('socialLinks')}
                  className="p-1 rounded-md text-text-secondary hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition cursor-pointer"
                  aria-label="Edit social links"
                >
                  <Edit3 size={13} />
                </button>
              )}
            </div>

            {!editingLinks ? (
              hasAnySocialLink ? (
                <div className="space-y-2 text-xs">
                  {socialLinks.github && (
                    <a
                      href={socialLinks.github}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border-color bg-surface-50 dark:bg-surface-800/50 hover:border-emerald-400 transition text-text-primary"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Github size={14} /> GitHub
                      </span>
                      <ExternalLink size={12} className="text-text-tertiary" />
                    </a>
                  )}
                  {socialLinks.linkedin && (
                    <a
                      href={socialLinks.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border-color bg-surface-50 dark:bg-surface-800/50 hover:border-emerald-400 transition text-text-primary"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Linkedin size={14} /> LinkedIn
                      </span>
                      <ExternalLink size={12} className="text-text-tertiary" />
                    </a>
                  )}
                  {socialLinks.website && (
                    <a
                      href={socialLinks.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border-color bg-surface-50 dark:bg-surface-800/50 hover:border-emerald-400 transition text-text-primary"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Globe size={14} /> Portfolio / Website
                      </span>
                      <ExternalLink size={12} className="text-text-tertiary" />
                    </a>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => startEditingField('socialLinks')}
                  className="w-full py-3 rounded-lg border border-dashed border-border-color text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add GitHub, LinkedIn or Portfolio</span>
                </button>
              )
            ) : (
              <form onSubmit={handleSaveLinks} className="space-y-2.5 text-xs">
                <div>
                  <label className="text-[11px] font-semibold text-text-secondary" htmlFor="link-github">
                    GitHub URL
                  </label>
                  <input
                    id="link-github"
                    type="url"
                    placeholder="https://github.com/username"
                    value={linksDraft.github}
                    onChange={(e) => setLinksDraft((p) => ({ ...p, github: e.target.value }))}
                    className="input-field text-xs py-1.5 mt-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-text-secondary" htmlFor="link-linkedin">
                    LinkedIn URL
                  </label>
                  <input
                    id="link-linkedin"
                    type="url"
                    placeholder="https://linkedin.com/in/username"
                    value={linksDraft.linkedin}
                    onChange={(e) => setLinksDraft((p) => ({ ...p, linkedin: e.target.value }))}
                    className="input-field text-xs py-1.5 mt-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-text-secondary" htmlFor="link-website">
                    Portfolio / Website
                  </label>
                  <input
                    id="link-website"
                    type="url"
                    placeholder="https://yoursite.com"
                    value={linksDraft.website}
                    onChange={(e) => setLinksDraft((p) => ({ ...p, website: e.target.value }))}
                    className="input-field text-xs py-1.5 mt-1"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingLinks(false)}
                    disabled={linksSaving}
                    className="btn btn-secondary btn-sm text-xs py-1 px-2.5"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={linksSaving}
                    className="btn btn-primary btn-sm text-xs py-1 px-3"
                  >
                    {linksSaving ? <ButtonLoader /> : 'Save'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Account Summary Card */}
          <div className="profile-card reading-surface rounded-xl p-5 border border-border-color shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-text-primary">
              Account Overview
            </h2>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary inline-flex items-center gap-1.5">
                  <Clock size={13} className="text-text-tertiary" />
                  Joined On
                </span>
                <span className="font-semibold text-text-primary">
                  {formatDate(user?.createdAt)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary inline-flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />
                  Email Verification
                </span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Verified
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary inline-flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-text-tertiary" />
                  Account ID
                </span>
                <span className="font-mono font-semibold text-text-primary">
                  {shortAccountId}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-border-color space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mb-2">
                Quick Links
              </p>
              <Link
                to="/dashboard"
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-text-secondary hover:text-emerald-800 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
              >
                <LayoutDashboard size={14} />
                <span>Dashboard</span>
              </Link>
              <Link
                to="/meetings"
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-text-secondary hover:text-emerald-800 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
              >
                <Video size={14} />
                <span>My Meetings</span>
              </Link>
              <Link
                to="/attendance"
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-text-secondary hover:text-emerald-800 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
              >
                <ClipboardList size={14} />
                <span>Attendance Records</span>
              </Link>
            </div>
          </div>
        </aside>

        {/* Right Main Column */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-5">
          {/* ==================== ABOUT SECTION (Inline Editable) ==================== */}
          <section id="bio-editor" className="profile-card reading-surface rounded-xl p-5 sm:p-6 border border-border-color shadow-sm">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-border-color">
              <div>
                <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                  <BookOpen size={16} className="text-emerald-700 dark:text-emerald-400" />
                  <span>About</span>
                </h2>
                <p className="text-xs text-text-secondary mt-0.5">
                  Share your study goals, background, or exams you are preparing for.
                </p>
              </div>
              {!editingBio && (
                <button
                  type="button"
                  onClick={() => startEditingField('bio')}
                  className="btn btn-secondary btn-sm text-xs flex items-center gap-1.5 shrink-0"
                >
                  <Edit3 size={13} />
                  <span>{user?.bio ? 'Edit' : 'Add'}</span>
                </button>
              )}
            </div>

            {!editingBio ? (
              user?.bio ? (
                <p className="mt-4 text-sm leading-relaxed text-text-primary whitespace-pre-line break-words">
                  {user.bio}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => startEditingField('bio')}
                  className="mt-4 w-full py-5 rounded-lg border border-dashed border-border-color text-xs font-medium text-text-secondary hover:text-emerald-700 dark:hover:text-emerald-400 hover:border-emerald-500 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Write a short summary about yourself</span>
                </button>
              )
            ) : (
              <div className="mt-4 space-y-3">
                <textarea
                  rows={4}
                  maxLength={MAX_BIO}
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  placeholder="Example: Final-year B.Tech CSE student preparing for GATE and placements. Focused on DSA, DBMS, and full-stack web development."
                  className="input-field text-sm resize-y"
                  autoFocus
                />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-text-secondary font-mono">
                    {bioDraft.length} / {MAX_BIO}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingBio(false)}
                      disabled={bioSaving}
                      className="btn btn-secondary btn-sm"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveBio}
                      disabled={bioSaving}
                      className="btn btn-primary btn-sm flex items-center gap-1.5"
                    >
                      {bioSaving ? <ButtonLoader /> : <><Save size={13} /> Save About</>}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ==================== SKILLS & SUBJECTS (GFG / LinkedIn Style) ==================== */}
          <section id="skills-editor" className="profile-card reading-surface rounded-xl p-5 sm:p-6 border border-border-color shadow-sm">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-border-color">
              <div>
                <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                  <Sparkles size={16} className="text-emerald-700 dark:text-emerald-400" />
                  <span>Skills & Subjects</span>
                </h2>
                <p className="text-xs text-text-secondary mt-0.5">
                  Highlight your core topics, programming languages, or exam subjects (up to {MAX_SKILLS}).
                </p>
              </div>
              {!editingSkills && (
                <button
                  type="button"
                  onClick={() => startEditingField('skills')}
                  className="btn btn-secondary btn-sm text-xs flex items-center gap-1.5 shrink-0"
                >
                  <Edit3 size={13} />
                  <span>{skills.length > 0 ? 'Manage' : 'Add'}</span>
                </button>
              )}
            </div>

            {!editingSkills ? (
              skills.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  <p className="text-xs text-text-secondary">
                    No skills added yet. Quick-add popular topics or customize your own:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGESTED_SKILLS.slice(0, 8).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setSkillsDraft([s]);
                          setSkillInput('');
                          setEditingSkills(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border border-border-color bg-surface-50 dark:bg-surface-800 text-text-secondary hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400 transition cursor-pointer"
                      >
                        <Plus size={11} />
                        <span>{s}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addSkillTag(skillInput);
                      }
                    }}
                    maxLength={32}
                    placeholder="Type a skill or subject and press Enter..."
                    className="input-field text-sm flex-1"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => addSkillTag(skillInput)}
                    disabled={!skillInput.trim() || skillsDraft.length >= MAX_SKILLS}
                    className="btn btn-secondary btn-sm px-3 shrink-0"
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>

                {skillsDraft.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {skillsDraft.map((skill) => (
                      <span
                        key={skill}
                        className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60"
                      >
                        <span>{skill}</span>
                        <button
                          type="button"
                          onClick={() => removeSkillTag(skill)}
                          className="p-0.5 rounded-full hover:bg-emerald-200/70 dark:hover:bg-emerald-800/70 cursor-pointer"
                          aria-label={`Remove ${skill}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mb-2">
                    Suggestions ({skillsDraft.length}/{MAX_SKILLS})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGESTED_SKILLS.filter(
                      (s) => !skillsDraft.some((d) => d.toLowerCase() === s.toLowerCase())
                    ).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => addSkillTag(s)}
                        disabled={skillsDraft.length >= MAX_SKILLS}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border border-border-color bg-surface-50 dark:bg-surface-800 text-text-secondary hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400 disabled:opacity-50 transition cursor-pointer"
                      >
                        <Plus size={11} />
                        <span>{s}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-color">
                  <button
                    type="button"
                    onClick={() => setEditingSkills(false)}
                    disabled={skillsSaving}
                    className="btn btn-secondary btn-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSkills}
                    disabled={skillsSaving}
                    className="btn btn-primary btn-sm flex items-center gap-1.5"
                  >
                    {skillsSaving ? <ButtonLoader /> : <><Save size={13} /> Save Skills</>}
                  </button>
                </div>
              </div>
            )}
          </section>

          {!isEditing ? (
            <>
              {/* Personal Information Card */}
              <section className="profile-card reading-surface rounded-xl p-5 sm:p-6 border border-border-color shadow-sm">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-border-color">
                  <div>
                    <h2 className="text-base font-bold text-text-primary">
                      Personal Information
                    </h2>
                    <p className="text-xs text-text-secondary mt-0.5">
                      Your identity and primary contact details on StudyHub.
                    </p>
                  </div>
                  <button
                    onClick={() => startEditingField('name')}
                    className="btn btn-secondary btn-sm text-xs flex items-center gap-1.5 shrink-0"
                  >
                    <Edit3 size={13} />
                    <span>Edit</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8 mt-1">
                  <DetailItem
                    icon={User}
                    label="Full Name"
                    value={user?.name}
                    placeholder="Add full name"
                    fieldId="name"
                    onAdd={startEditingField}
                  />
                  <DetailItem
                    icon={Mail}
                    label="Email Address"
                    value={user?.email}
                    onAdd={startEditingField}
                    action={
                      user?.email ? (
                        <button
                          type="button"
                          onClick={handleCopyEmail}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium text-text-secondary hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors cursor-pointer"
                          title="Copy email address"
                          aria-label="Copy email address"
                        >
                          {emailCopied ? <Check size={12} /> : <Copy size={12} />}
                          <span>{emailCopied ? 'Copied' : 'Copy'}</span>
                        </button>
                      ) : null
                    }
                  />
                  <DetailItem
                    icon={Calendar}
                    label="Age"
                    value={user?.age ? `${user.age} years old` : ''}
                    placeholder="Add your age"
                    fieldId="age"
                    onAdd={startEditingField}
                  />
                  <DetailItem
                    icon={Phone}
                    label="Mobile Number"
                    value={user?.mobile}
                    placeholder="Add mobile number"
                    fieldId="mobile"
                    onAdd={startEditingField}
                  />
                  <DetailItem
                    icon={MapPin}
                    label="Location"
                    value={user?.location}
                    placeholder="Add city or country"
                    fieldId="location"
                    onAdd={startEditingField}
                  />
                  <DetailItem
                    icon={Sparkles}
                    label="Headline"
                    value={user?.headline}
                    placeholder="Add short headline"
                    fieldId="headline"
                    onAdd={startEditingField}
                  />
                </div>
              </section>

              {/* Academic & Professional Card */}
              <section className="profile-card reading-surface rounded-xl p-5 sm:p-6 border border-border-color shadow-sm">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-border-color">
                  <div>
                    <h2 className="text-base font-bold text-text-primary">
                      Academic & Professional Details
                    </h2>
                    <p className="text-xs text-text-secondary mt-0.5">
                      Used to personalize your classes, mock tests, and collaboration rooms.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8 mt-1">
                  <DetailItem
                    icon={Briefcase}
                    label="Role"
                    value={user?.role}
                    placeholder="Select role"
                    fieldId="role"
                    onAdd={startEditingField}
                  />
                  <DetailItem
                    icon={Award}
                    label="Experience Level"
                    value={user?.experienceLevel || 'Beginner'}
                    badge={getExperienceBadgeClass(user?.experienceLevel || 'Beginner')}
                    onAdd={startEditingField}
                  />
                  <DetailItem
                    icon={GraduationCap}
                    label="Study / Exam Preparation Field"
                    value={user?.studyOrPreparation}
                    placeholder="Add study or exam field"
                    fieldId="studyOrPreparation"
                    onAdd={startEditingField}
                  />
                  <DetailItem
                    icon={Building}
                    label="Institution / Organization"
                    value={user?.institution}
                    placeholder="Add college, school, or company"
                    fieldId="institution"
                    onAdd={startEditingField}
                  />
                </div>
              </section>
            </>
          ) : (
            /* EDIT PROFILE FORM */
            <form
              onSubmit={handleSubmit}
              className="profile-card reading-surface rounded-xl p-5 sm:p-6 border border-border-color shadow-sm space-y-6"
            >
              <div className="border-b border-border-color pb-3">
                <h2 className="text-base font-bold text-text-primary">
                  Edit Profile Details
                </h2>
                <p className="text-xs text-text-secondary mt-0.5">
                  Changes are saved immediately to your StudyHub account.
                </p>
              </div>

              {/* Personal Group */}
              <div className="space-y-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Identity & Contact
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label" htmlFor="name">
                      Full Name <span className="text-emerald-600 dark:text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                        <User size={16} />
                      </div>
                      <input
                        id="name"
                        name="name"
                        type="text"
                        required
                        value={formData.name}
                        onChange={handleChange}
                        className="input-field pl-10 text-sm"
                        placeholder="Your Full Name"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="label" htmlFor="location">
                      Location
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                        <MapPin size={16} />
                      </div>
                      <input
                        id="location"
                        name="location"
                        type="text"
                        maxLength={100}
                        value={formData.location}
                        onChange={handleChange}
                        className="input-field pl-10 text-sm"
                        placeholder="e.g. Pune, India"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor="headline">
                    Profile Headline
                  </label>
                  <input
                    id="headline"
                    name="headline"
                    type="text"
                    maxLength={MAX_HEADLINE}
                    value={formData.headline}
                    onChange={handleChange}
                    className="input-field text-sm"
                    placeholder="e.g. B.Tech CSE '26 • GATE Aspirant • Full-Stack Learner"
                  />
                  <p className="text-[11px] text-text-tertiary mt-1 text-right font-mono">
                    {formData.headline.length} / {MAX_HEADLINE}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label" htmlFor="age">
                      Age <span className="text-emerald-600 dark:text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                        <Calendar size={16} />
                      </div>
                      <input
                        id="age"
                        name="age"
                        type="number"
                        min={10}
                        max={120}
                        required
                        value={formData.age}
                        onChange={handleChange}
                        className="input-field pl-10 text-sm"
                        placeholder="e.g. 22"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="label" htmlFor="mobile">
                      Mobile Number
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                        <Phone size={16} />
                      </div>
                      <input
                        id="mobile"
                        name="mobile"
                        type="tel"
                        value={formData.mobile}
                        onChange={handleChange}
                        className="input-field pl-10 text-sm"
                        placeholder="e.g. +91 98765 43210"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Academic & Career Group */}
              <div className="space-y-4 pt-4 border-t border-border-color">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Academic & Professional Details
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label" htmlFor="role">
                      Role <span className="text-emerald-600 dark:text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                        <Briefcase size={16} />
                      </div>
                      <select
                        id="role"
                        name="role"
                        value={formData.role}
                        onChange={handleChange}
                        className="input-field pl-10 text-sm"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="label" htmlFor="experienceLevel">
                      Experience Level
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                        <Award size={16} />
                      </div>
                      <select
                        id="experienceLevel"
                        name="experienceLevel"
                        value={formData.experienceLevel}
                        onChange={handleChange}
                        className="input-field pl-10 text-sm"
                      >
                        {EXPERIENCE_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label" htmlFor="studyOrPreparation">
                      Study / Exam Preparation Field
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                        <GraduationCap size={16} />
                      </div>
                      <select
                        id="studyOrPreparation"
                        name="studyOrPreparation"
                        value={formData.studyOrPreparation}
                        onChange={handleChange}
                        className="input-field pl-10 text-sm"
                      >
                        <option value="">Select field...</option>
                        {!PREPARATION_OPTIONS.includes(formData.studyOrPreparation) &&
                          formData.studyOrPreparation && (
                            <option value={formData.studyOrPreparation}>
                              {formData.studyOrPreparation}
                            </option>
                          )}
                        {PREPARATION_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="label" htmlFor="institution">
                      Institution / Organization
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                        <Building size={16} />
                      </div>
                      <input
                        id="institution"
                        name="institution"
                        type="text"
                        placeholder="e.g. IIT / University / Company"
                        value={formData.institution}
                        onChange={handleChange}
                        className="input-field pl-10 text-sm"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-border-color flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={loading}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-primary flex items-center gap-2"
                >
                  {loading ? (
                    <ButtonLoader />
                  ) : (
                    <>
                      <Save size={16} />
                      <span>Save Changes</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Lazy-loaded Interactive Avatar Upload & Crop Modal */}
      {avatarModalOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
              <div className="px-5 py-4 rounded-xl bg-white dark:bg-[#1c1c1c] border border-border-color shadow-lg">
                <ButtonLoader />
              </div>
            </div>
          }
        >
          <AvatarCropModal
            isOpen={avatarModalOpen}
            currentAvatar={user?.avatar}
            userName={displayName}
            onClose={() => setAvatarModalOpen(false)}
            onSave={handleSaveAvatar}
            onRemove={handleRemoveAvatar}
            saving={avatarSaving}
          />
        </Suspense>
      )}
    </div>
  );
};
