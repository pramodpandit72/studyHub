import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { userApi } from '../services/auth.api';
import { ButtonLoader } from '../components/common/Loader';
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
} from 'lucide-react';

const ROLES = [
  'Student',
  'Teacher',
  'Trainer',
  'Mentor',
  'Working Professional',
  'Other',
];

const EXPERIENCE_LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

const PREPARATION_OPTIONS = [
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

const getInitials = (name) => {
  if (!name || typeof name !== 'string') return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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

export const Profile = () => {
  const { user, updateUser } = useAuth();
  const { success, error } = useToast();

  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);
  const [focusField, setFocusField] = useState(null);

  const [formData, setFormData] = useState({
    name: user?.name || '',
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
        if (el) el.focus();
        setFocusField(null);
      }, 40);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isEditing, focusField]);

  const startEditingField = (fieldId = null) => {
    setFocusField(fieldId);
    setIsEditing(true);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleCancel = () => {
    if (user) {
      setFormData({
        name: user.name || '',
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
        age: parsedAge,
        role: formData.role,
        mobile: formData.mobile.trim(),
        studyOrPreparation: formData.studyOrPreparation.trim(),
        institution: formData.institution.trim(),
        experienceLevel: formData.experienceLevel,
      };

      const { data } = await userApi.updateProfile(payload);
      const updatedUser = data.data.user;

      updateUser(updatedUser);
      setIsEditing(false);
      success('Profile updated successfully!');
    } catch (err) {
      error(err.response?.data?.message || 'Failed to update profile. Please try again.');
    } finally {
      setLoading(false);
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

  const completion = useMemo(() => {
    const checks = [
      { id: 'name', label: 'Full Name', filled: Boolean(user?.name?.trim()) },
      { id: 'age', label: 'Age', filled: Boolean(user?.age) },
      { id: 'role', label: 'Role', filled: Boolean(user?.role) },
      { id: 'mobile', label: 'Mobile Number', filled: Boolean(user?.mobile?.trim()) },
      {
        id: 'studyOrPreparation',
        label: 'Study / Exam Field',
        filled: Boolean(user?.studyOrPreparation?.trim()),
      },
      {
        id: 'institution',
        label: 'Institution',
        filled: Boolean(user?.institution?.trim()),
      },
    ];
    const done = checks.filter((c) => c.filled).length;
    const missing = checks.filter((c) => !c.filled);
    return {
      percent: Math.round((done / checks.length) * 100),
      done,
      total: checks.length,
      missing,
    };
  }, [user]);

  const shortAccountId = user?._id ? `SH-${String(user._id).slice(-6).toUpperCase()}` : '—';
  const initials = getInitials(user?.name);

  const DetailItem = ({ icon: Icon, label, value, placeholder, fieldId, badge, action }) => (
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
              onClick={() => startEditingField(fieldId)}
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
  );

  return (
    <div className="w-full max-w-none px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-8 space-y-5">
      {/* Hero Identity Card */}
      <section className="card reading-surface p-0 overflow-hidden rounded-2xl border border-border-color shadow-sm">
        {/* Refined Emerald Cover Banner */}
        <div
          className="h-24 sm:h-28 w-full relative overflow-hidden"
          style={{
            background:
              'linear-gradient(125deg, #064e3b 0%, #047857 52%, #0d9488 100%)',
          }}
        >
          <div
            className="absolute inset-0 opacity-15"
            style={{
              backgroundImage:
                'radial-gradient(circle at 20% 35%, #ffffff 0%, transparent 45%), radial-gradient(circle at 85% 70%, #a7f3d0 0%, transparent 40%)',
            }}
          />
          <div className="absolute right-4 sm:right-5 top-3.5 flex items-center gap-2">
            {isEditing && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white text-emerald-900 text-[11px] font-semibold shadow-xs">
                <Edit3 size={11} />
                <span>Editing Mode</span>
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-[11px] font-medium text-emerald-50">
              <ShieldCheck size={13} />
              <span>StudyHub Member</span>
            </span>
            <span className="font-mono text-[11px] font-medium px-2.5 py-1 rounded-full bg-black/20 backdrop-blur-sm border border-white/15 text-emerald-50">
              {shortAccountId}
            </span>
          </div>
        </div>

        {/* Identity Row */}
        <div className="px-5 sm:px-8 pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-11">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              {/* Avatar Monogram */}
              <div className="relative w-24 h-24 rounded-2xl bg-emerald-800 text-emerald-50 font-bold text-3xl tracking-tight flex items-center justify-center border-4 border-white dark:border-[#1c1c1c] shadow-md shrink-0 select-none">
                {initials}
                <span
                  className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white dark:border-[#1c1c1c]"
                  title="Active account"
                />
              </div>

              <div className="pb-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-text-primary truncate">
                    {user?.name || 'StudyHub User'}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                    {user?.role || 'Member'}
                  </span>
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-text-secondary">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Mail size={14} className="text-text-tertiary shrink-0" />
                    <span className="truncate">{user?.email || '—'}</span>
                  </span>
                  {user?.studyOrPreparation && (
                    <>
                      <span className="hidden sm:inline text-border-color">•</span>
                      <span className="inline-flex items-center gap-1.5">
                        <GraduationCap size={14} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span>{user.studyOrPreparation}</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Hero Actions */}
            <div className="flex items-center gap-2.5 sm:pb-1 shrink-0">
              {!isEditing ? (
                <button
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

          {/* Quick Account Highlights Strip */}
          <div className="mt-6 pt-5 border-t border-border-color grid grid-cols-2 lg:grid-cols-4 gap-4">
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
                Member Since
              </p>
              <p className="mt-1 text-sm font-bold text-text-primary">
                {formatDate(user?.createdAt, true)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                Account Status
              </p>
              <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Active
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Completion & Account Overview */}
        <aside className="space-y-5 lg:col-span-4 xl:col-span-3">
          {/* Profile Completion Card */}
          <div className="card reading-surface rounded-xl p-5 border border-border-color shadow-sm">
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
                ? 'Your profile is complete and looks great.'
                : `${completion.done} of ${completion.total} details completed. Add the remaining items below.`}
            </p>

            {completion.missing.length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-2">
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

          {/* Account Summary Card */}
          <div className="card reading-surface rounded-xl p-5 border border-border-color shadow-sm space-y-4">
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

        {/* Right Column: Structured Info Cards or Edit Form */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-5">
          {!isEditing ? (
            <>
              {/* Personal Information Card */}
              <section className="card reading-surface rounded-xl p-5 sm:p-6 border border-border-color shadow-sm">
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
                  />
                  <DetailItem
                    icon={Mail}
                    label="Email Address"
                    value={user?.email}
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
                  />
                  <DetailItem
                    icon={Phone}
                    label="Mobile Number"
                    value={user?.mobile}
                    placeholder="Add mobile number"
                    fieldId="mobile"
                  />
                </div>
              </section>

              {/* Academic & Professional Card */}
              <section className="card reading-surface rounded-xl p-5 sm:p-6 border border-border-color shadow-sm">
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
                  />
                  <DetailItem
                    icon={Award}
                    label="Experience Level"
                    value={user?.experienceLevel || 'Beginner'}
                    badge={getExperienceBadgeClass(user?.experienceLevel || 'Beginner')}
                  />
                  <DetailItem
                    icon={GraduationCap}
                    label="Study / Exam Preparation Field"
                    value={user?.studyOrPreparation}
                    placeholder="Add study or exam field"
                    fieldId="studyOrPreparation"
                  />
                  <DetailItem
                    icon={Building}
                    label="Institution / Organization"
                    value={user?.institution}
                    placeholder="Add college, school, or company"
                    fieldId="institution"
                  />
                </div>
              </section>
            </>
          ) : (
            /* EDIT PROFILE FORM */
            <form
              onSubmit={handleSubmit}
              className="card reading-surface rounded-xl p-5 sm:p-6 border border-border-color shadow-sm space-y-6"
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
                  Personal Information
                </p>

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
    </div>
  );
};
