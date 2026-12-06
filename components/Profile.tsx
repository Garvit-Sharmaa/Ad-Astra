import { useState, useEffect } from 'react';
import { User, MedicalProfile } from '../types';
import { useTranslation } from 'react-i18next';
import { updateUserProfile, fetchUserProfile } from '../services/AIService';
import LoadingSpinner from './LoadingSpinner';

interface ProfileProps {
  user: User;
  onBack: () => void;
  onUpdateUser: (updatedUser: User, token?: string) => void;
}

const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const DetailItem = ({ icon, label, value }: { icon: string; label: string; value?: string }) => (
  <div className="flex items-center gap-3.5 p-4 rounded-xl bg-bg-primary border border-border-primary">
    <div className="w-10 h-10 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center flex-shrink-0">
      <i className={`fas ${icon} text-sm`} />
    </div>
    <div className="min-w-0">
      <p className="text-[11px] font-bold text-text-tertiary uppercase tracking-wider">{label}</p>
      <p className="font-bold text-text-primary text-sm sm:text-base mt-0.5 truncate">
        {value || 'Not Recorded'}
      </p>
    </div>
  </div>
);

const TagSection = ({
  icon,
  label,
  items,
  tone = 'default',
}: {
  icon: string;
  label: string;
  items?: string[];
  tone?: 'default' | 'warn';
}) => (
  <div className="p-4 rounded-xl bg-bg-primary border border-border-primary space-y-2">
    <p className="text-[11px] font-bold text-text-tertiary uppercase tracking-wider flex items-center gap-1.5">
      <i className={`fas ${icon} ${tone === 'warn' ? 'text-amber-500' : 'text-brand-primary'}`} />
      {label}
    </p>
    {items && items.length > 0 ? (
      <div className="flex flex-wrap gap-1.5">
        {items.map((item, idx) => (
          <span
            key={idx}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
              tone === 'warn'
                ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
                : 'bg-bg-secondary text-text-primary border-border-primary'
            }`}
          >
            {item}
          </span>
        ))}
      </div>
    ) : (
      <p className="text-xs text-text-tertiary">None recorded</p>
    )}
  </div>
);

const Profile = ({ user, onBack, onUpdateUser }: ProfileProps) => {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const [editedName, setEditedName] = useState(user.name);
  const [editedPhone, setEditedPhone] = useState(user.phone);
  const [age, setAge] = useState<string>(user.medicalProfile?.age ? String(user.medicalProfile.age) : '');
  const [sex, setSex] = useState<string>(user.medicalProfile?.sex || '');
  const [bloodGroup, setBloodGroup] = useState<string>(user.medicalProfile?.bloodGroup || '');
  const [abhaId, setAbhaId] = useState<string>(user.medicalProfile?.abhaId || '');
  const [allergiesText, setAllergiesText] = useState<string>(
    (user.medicalProfile?.allergies || []).join(', ')
  );
  const [conditionsText, setConditionsText] = useState<string>(
    (user.medicalProfile?.chronicConditions || []).join(', ')
  );
  const [medicationsText, setMedicationsText] = useState<string>(
    (user.medicalProfile?.medications || []).join(', ')
  );

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const syncFromProfile = (u: User) => {
    setEditedName(u.name);
    setEditedPhone(u.phone);
    setAge(u.medicalProfile?.age ? String(u.medicalProfile.age) : '');
    setSex(u.medicalProfile?.sex || '');
    setBloodGroup(u.medicalProfile?.bloodGroup || '');
    setAbhaId(u.medicalProfile?.abhaId || '');
    setAllergiesText((u.medicalProfile?.allergies || []).join(', '));
    setConditionsText((u.medicalProfile?.chronicConditions || []).join(', '));
    setMedicationsText((u.medicalProfile?.medications || []).join(', '));
  };

  useEffect(() => {
    if (user.isGuest) return;
    fetchUserProfile()
      .then(({ user: fresh }) => {
        if (fresh) {
          const merged: User = { ...user, ...fresh };
          onUpdateUser(merged);
          syncFromProfile(merged);
        }
      })
      .catch(() => {
        // Use cached user state
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getInitials = (name: string) => {
    if (!name) return '?';
    const parts = name.trim().split(' ').filter(Boolean);
    if (parts.length === 0) return '?';
    return parts.length > 1
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : parts[0][0].toUpperCase();
  };

  const splitCsv = (val: string): string[] =>
    val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editedName.trim()) {
      setError(t('error_name_empty'));
      return;
    }
    if (!/^\d{10}$/.test(editedPhone.trim())) {
      setError(t('error_invalid_phone_profile'));
      return;
    }
    if (abhaId.trim() && !/^\d{2}-?\d{4}-?\d{4}-?\d{4}$/.test(abhaId.trim())) {
      setError('ABHA Health ID must be 14 digits (e.g., 12-3456-7890-1234).');
      return;
    }

    setError('');
    setSuccess('');
    setIsLoading(true);

    const medicalProfile: MedicalProfile = {
      ...(age ? { age: Number(age) } : {}),
      ...(sex ? { sex: sex as MedicalProfile['sex'] } : {}),
      ...(bloodGroup ? { bloodGroup } : {}),
      ...(abhaId.trim() ? { abhaId: abhaId.trim() } : {}),
      allergies: splitCsv(allergiesText),
      chronicConditions: splitCsv(conditionsText),
      medications: splitCsv(medicationsText),
    };

    try {
      const result = await updateUserProfile({
        name: editedName.trim(),
        phone: editedPhone.trim(),
        medicalProfile,
      });
      onUpdateUser(result.user, result.token);
      setIsEditing(false);
      setSuccess('Profile and clinical health record saved.');
    } catch (err: any) {
      setError(err.message || t('error_server_connect'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancel = () => {
    syncFromProfile(user);
    setIsEditing(false);
    setError('');
  };

  const mp = user.medicalProfile;

  return (
    <div className="clinical-card overflow-hidden">
      <div className="px-6 py-5 border-b border-border-primary bg-bg-secondary flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-brand-primary text-white flex items-center justify-center font-extrabold text-lg flex-shrink-0">
            {getInitials(isEditing ? editedName : user.name)}
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
              Clinical Health Record &amp; ABHA Profile
            </p>
            <h2 className="text-xl font-extrabold text-text-primary">{t('profile_title')}</h2>
          </div>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={() => {
              setSuccess('');
              setIsEditing(true);
            }}
            className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 text-brand-primary border-brand-primary/30"
          >
            <i className="fas fa-pen" />
            <span>{t('edit_profile')}</span>
          </button>
        )}
      </div>

      <div className="p-6 sm:p-8 space-y-5">
        {error && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 rounded-lg text-xs font-medium flex items-center gap-2">
            <i className="fas fa-circle-exclamation" />
            <span>{error}</span>
          </div>
        )}

        {success && !isEditing && (
          <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-medium flex items-center gap-2">
            <i className="fas fa-check-circle" />
            <span>{success}</span>
          </div>
        )}

        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                  {t('profile_name')}
                </label>
                <input
                  type="text"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  className="input-base"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                  {t('profile_phone')}
                </label>
                <input
                  type="tel"
                  value={editedPhone}
                  onChange={(e) => setEditedPhone(e.target.value.replace(/\D/g, ''))}
                  className="input-base font-mono"
                  maxLength={10}
                  required
                />
              </div>
            </div>

            {user.role === 'PATIENT' && (
              <div className="pt-4 border-t border-border-primary space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-brand-primary">
                  Pre-Visit Medical Information (Shared with AI Triage &amp; Attending Clinician)
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      Age (Years)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={130}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      className="input-base font-mono"
                      placeholder="e.g., 34"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      Biological Sex
                    </label>
                    <select
                      value={sex}
                      onChange={(e) => setSex(e.target.value)}
                      className="input-base"
                    >
                      <option value="">Select</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      Blood Group
                    </label>
                    <select
                      value={bloodGroup}
                      onChange={(e) => setBloodGroup(e.target.value)}
                      className="input-base"
                    >
                      {BLOOD_GROUPS.map((bg) => (
                        <option key={bg || 'none'} value={bg}>
                          {bg || 'Not Specified'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                    ABHA Health ID (14-digit ABDM Number — Optional)
                  </label>
                  <input
                    type="text"
                    value={abhaId}
                    onChange={(e) => setAbhaId(e.target.value)}
                    className="input-base font-mono"
                    placeholder="12-3456-7890-1234"
                    maxLength={17}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      Known Allergies (comma separated)
                    </label>
                    <input
                      type="text"
                      value={allergiesText}
                      onChange={(e) => setAllergiesText(e.target.value)}
                      className="input-base"
                      placeholder="e.g., Penicillin, Sulfa drugs, Peanuts"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      Chronic Conditions (comma separated)
                    </label>
                    <input
                      type="text"
                      value={conditionsText}
                      onChange={(e) => setConditionsText(e.target.value)}
                      className="input-base"
                      placeholder="e.g., Type 2 Diabetes, Hypertension, Asthma"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      Current Medications (comma separated)
                    </label>
                    <input
                      type="text"
                      value={medicationsText}
                      onChange={(e) => setMedicationsText(e.target.value)}
                      className="input-base"
                      placeholder="e.g., Metformin 500mg, Amlodipine 5mg"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-border-primary flex flex-col sm:flex-row gap-3">
              <button
                type="submit"
                className="btn-primary flex-grow py-3 text-sm inline-flex items-center justify-center gap-2"
                disabled={isLoading}
              >
                {isLoading ? (
                  <LoadingSpinner />
                ) : (
                  <>
                    <i className="fas fa-check" />
                    <span>{t('save_changes')}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="btn-secondary sm:w-32 py-3 text-sm"
                disabled={isLoading}
              >
                {t('cancel')}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DetailItem icon="fa-user" label={t('profile_name')} value={user.name} />
              <DetailItem icon="fa-phone" label={t('profile_phone')} value={user.phone} />
              {user.role === 'PATIENT' ? (
                <>
                  <DetailItem
                    icon="fa-cake-candles"
                    label="Demographics"
                    value={
                      mp?.age || mp?.sex
                        ? `${mp?.age ? `${mp.age} yrs` : '--'} • ${mp?.sex || '--'}`
                        : 'Not Recorded'
                    }
                  />
                  <DetailItem icon="fa-droplet" label="Blood Group" value={mp?.bloodGroup} />
                  {mp?.abhaId && (
                    <DetailItem icon="fa-id-card" label="ABHA Health ID" value={mp.abhaId} />
                  )}
                </>
              ) : (
                <>
                  <DetailItem icon="fa-id-badge" label="Account Role" value={user.role} />
                  {user.hospitalName && (
                    <DetailItem icon="fa-hospital" label="Assigned Facility" value={user.hospitalName} />
                  )}
                </>
              )}
            </div>

            {user.role === 'PATIENT' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <TagSection
                  icon="fa-triangle-exclamation"
                  label="Allergies"
                  items={mp?.allergies}
                  tone="warn"
                />
                <TagSection
                  icon="fa-heart-pulse"
                  label="Chronic Conditions"
                  items={mp?.chronicConditions}
                />
                <TagSection
                  icon="fa-pills"
                  label="Active Medications"
                  items={mp?.medications}
                />
              </div>
            )}

            <div className="pt-3 border-t border-border-primary">
              <button
                type="button"
                onClick={onBack}
                className="btn-secondary w-full sm:w-auto px-6 py-2.5 text-sm"
              >
                <i className="fas fa-arrow-left mr-2 text-xs" />
                {t('back_to_home')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Profile;
