import React, { useState, useEffect, useContext, useCallback } from 'react';
import { AuthContext } from '../../context/AuthContext';
import axios from 'axios';
import Toast from '../../Components/Toast/Toast';
import { BASE_URL } from '../../utils/config';
import './GuideProfile.css';

const defaultBackground = "/images/default-profile-bg.jpg";

const REGION_OPTIONS = [
  'Queenstown', 'Christchurch', 'Wanaka', 'Dunedin',
  'Te Anau', 'Milford Sound', 'Kaikoura', 'Nelson', 'Franz Josef'
];

const InfoBlock = ({ field, label, value, placeholder = "Not set", editable = true, type = 'text', options, editingField, inlineValue, setInlineValue, saveInlineEdit, cancelInlineEdit, startInlineEdit }) => {
  const isEditingThis = editingField === field;
  const inputRef = React.useRef(null);

  React.useEffect(() => {
    if (isEditingThis && inputRef.current) {
      const timer = setTimeout(() => inputRef.current.focus(), 200);
      return () => clearTimeout(timer);
    }
  }, [isEditingThis]);

  if (isEditingThis) {
    return (
      <div className="info-block editing">
        <span className="info-block-label">{label}</span>
        {type === 'select' ? (
          <select
            ref={inputRef}
            className="info-block-input"
            value={inlineValue}
            onChange={(e) => setInlineValue(e.target.value)}
          >
            <option value="">{placeholder}</option>
            {(options || REGION_OPTIONS).map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        ) : type === 'textarea' ? (
          <textarea
            ref={inputRef}
            className="info-block-input"
            value={inlineValue}
            onChange={(e) => setInlineValue(e.target.value)}
            rows={3}
          />
        ) : (
          <input
            ref={inputRef}
            className="info-block-input"
            type={type}
            value={inlineValue}
            onChange={(e) => setInlineValue(field === 'phone' ? e.target.value.replace(/\D/g, '') : e.target.value)}
          />
        )}
        <div className="info-block-actions">
          <button className="info-block-btn save" onClick={() => saveInlineEdit(field)} title="Save">
            <i className="ri-check-line"></i>
          </button>
          <button className="info-block-btn cancel" onClick={cancelInlineEdit} title="Cancel">
            <i className="ri-close-line"></i>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="info-block">
      <span className="info-block-label">{label}</span>
      <span className="info-block-value">{value || placeholder}</span>
      {editable && (
        <button className="info-block-edit-btn" onClick={() => startInlineEdit(field)}>
          Edit
        </button>
      )}
    </div>
  );
};

const GuideProfile = () => {
  const { user, dispatch } = useContext(AuthContext);
  const [profile, setProfile] = useState(null);
  const [guideProfile, setGuideProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [bgUrl, setBgUrl] = useState(() => localStorage.getItem("guide_profile_bg") || defaultBackground);

  const [editForm, setEditForm] = useState({
    username: "",
    phone: "",
    bio: "",
    age: "",
    interests: "",
    region: "",
    languages: "",
  });

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
  });

  // Inline editing state
  const [editingField, setEditingField] = useState(null);
  const [inlineValue, setInlineValue] = useState("");

  // Toast state
  const [toast, setToast] = useState({ visible: false, message: '', type: 'success' });

  const showToast = useCallback((message, type = 'success') => {
    setToast({ visible: true, message, type });
  }, []);

  const hideToast = useCallback(() => {
    setToast(prev => ({ ...prev, visible: false }));
  }, []);

  const fetchProfile = async () => {
    setProfile(null);
    setGuideProfile(null);
    if (!user || !user.token) return;
    try {
      const [userRes, guideRes] = await Promise.all([
        axios.get(`${BASE_URL}/users/me`, {
          headers: { authorization: user.token },
        }),
        axios.get(`${BASE_URL}/users/me/guide-profile`, {
          headers: { authorization: user.token },
        }).catch(() => ({ data: { data: null } })),
      ]);
      setProfile(userRes.data.data);
      setGuideProfile(guideRes.data?.data || null);
      setEditForm({
        username: userRes.data.data.username || "",
        phone: userRes.data.data.phone || "",
        bio: userRes.data.data.bio || "",
        age: userRes.data.data.age != null ? String(userRes.data.data.age) : "",
        interests: userRes.data.data.interests || "",
        region: guideRes.data?.data?.region || "",
        languages: (guideRes.data?.data?.languages || []).join(", "),
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleAvatarUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Please upload an image file", "error");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast("Image size should be less than 2MB", "error");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const res = await axios.put(
          `${BASE_URL}/users/me`,
          { photo: reader.result },
          { headers: { authorization: user.token } }
        );
        if (res.data?.data) {
          dispatch({ type: "UPDATE_USER", payload: res.data.data });
        }
        fetchProfile();
        showToast("Avatar updated successfully!");
      } catch (err) {
        showToast("Failed to update avatar", "error");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    try {
      const userPayload = {
        username: editForm.username,
        phone: editForm.phone,
        bio: editForm.bio,
        interests: editForm.interests,
        age: editForm.age ? Number(editForm.age) : null,
      };
      const userRes = await axios.put(
        `${BASE_URL}/users/me`,
        userPayload,
        { headers: { authorization: user.token } }
      );
      const guidePayload = {
        region: editForm.region,
        languages: editForm.languages.split(",").map(s => s.trim()).filter(Boolean),
      };
      await axios.put(
        `${BASE_URL}/users/me/guide-profile`,
        guidePayload,
        { headers: { authorization: user.token } }
      );
      setIsEditing(false);
      if (userRes.data?.data) {
        dispatch({ type: "UPDATE_USER", payload: userRes.data.data });
      }
      setTimeout(() => fetchProfile(), 100);
      showToast("Profile updated successfully!");
    } catch (err) {
      const msg = err.response?.data?.message || err.response?.data?.error || "";
      showToast(`Update failed! ${msg}`, "error");
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      await axios.put(
        `${BASE_URL}/users/change-password`,
        passwordForm,
        { headers: { authorization: user.token } }
      );
      showToast("Password changed successfully!");
      setPasswordForm({ currentPassword: "", newPassword: "" });
      setShowPassword(false);
    } catch (err) {
      showToast("Failed to change password!", "error");
    }
  };

  // Inline editing handlers
  const startInlineEdit = (field) => {
    setEditingField(field);
    let val = "";
    if (field === 'region') {
      val = guideProfile?.region || "";
    } else if (field === 'languages') {
      val = (guideProfile?.languages || []).join(", ");
    } else {
      val = profile?.[field] || "";
      if (field === 'age' && profile?.age != null) val = String(profile.age);
    }
    setInlineValue(val);
  };

  const cancelInlineEdit = () => {
    setEditingField(null);
    setInlineValue("");
  };

  const saveInlineEdit = async (field) => {
    try {
      // GuideProfile fields
      if (field === 'region' || field === 'languages') {
        const payload = {};
        if (field === 'languages') {
          payload[field] = inlineValue.split(",").map(s => s.trim()).filter(Boolean);
        } else {
          payload[field] = inlineValue;
        }
        await axios.put(
          `${BASE_URL}/users/me/guide-profile`,
          payload,
          { headers: { authorization: user.token } }
        );
        setEditingField(null);
        setInlineValue("");
        setTimeout(() => fetchProfile(), 100);
        showToast(`${field.charAt(0).toUpperCase() + field.slice(1)} updated successfully!`);
        return;
      }

      // User fields
      const payload = {};
      if (field === 'age') {
        payload[field] = inlineValue ? Number(inlineValue) : null;
      } else {
        payload[field] = inlineValue;
      }
      const res = await axios.put(
        `${BASE_URL}/users/me`,
        payload,
        { headers: { authorization: user.token } }
      );
      setEditingField(null);
      setInlineValue("");
      if (res.data?.data) {
        dispatch({ type: "UPDATE_USER", payload: res.data.data });
      }
      setTimeout(() => fetchProfile(), 100);
      showToast(`${field.charAt(0).toUpperCase() + field.slice(1)} updated successfully!`);
    } catch (err) {
      const msg = err.response?.data?.message || err.response?.data?.error || "";
      if (err.response?.status === 409) {
        showToast("名字重复，请换其他的名字", "error");
      } else {
        showToast(`Update failed! ${msg}`, "error");
      }
    }
  };

  const avatarUrl = profile?.photo
    ? profile.photo
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.username || "Guide")}&background=10B981&color=fff&size=256`;

  const computeProgress = () => {
    if (!profile) return 0;
    let filled = 0;
    const fields = [
      profile.username,
      profile.email,
      profile.role,
      profile.phone,
      profile.bio,
      profile.photo,
      profile.age != null ? String(profile.age) : "",
      profile.interests,
    ];
    fields.forEach((f) => { if (f && String(f).trim()) filled++; });
    return Math.round((filled / fields.length) * 100);
  };

  const renderStars = (rating) => {
    const fullStars = Math.floor(rating);
    const halfStar = rating % 1 >= 0.5;
    const emptyStars = 5 - fullStars - (halfStar ? 1 : 0);
    return (
      <span className="star-rating">
        {Array(fullStars).fill().map((_, i) => <i key={`f${i}`} className="ri-star-fill"></i>)}
        {halfStar && <i key="h" className="ri-star-half-fill"></i>}
        {Array(emptyStars).fill().map((_, i) => <i key={`e${i}`} className="ri-star-line"></i>)}
      </span>
    );
  };

  const progress = computeProgress();

  const infoBlockProps = {
    editingField,
    inlineValue,
    setInlineValue,
    saveInlineEdit,
    cancelInlineEdit,
    startInlineEdit,
  };

  const handleBgUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Please upload an image file", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Image size should be less than 5MB", "error");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const url = reader.result;
      setBgUrl(url);
      localStorage.setItem("guide_profile_bg", url);
      showToast("Background updated!");
    };
    reader.readAsDataURL(file);
  };

  if (!user) return (
    <div className="profile-page guide-theme" style={{ backgroundImage: `url(${bgUrl})` }}>
      <div className="profile-card-empty">
        <i className="ri-user-unfollow-line" style={{ fontSize: 48, color: '#94a3b8' }}></i>
        <h2>Please login</h2>
        <p>Sign in to view your guide profile</p>
      </div>
    </div>
  );

  return (
    <div className="profile-page guide-theme" style={{ backgroundImage: `url(${bgUrl})` }}>
      <Toast message={toast.message} type={toast.type} visible={toast.visible} onClose={hideToast} />
      <label className="bg-switcher" title="Upload Background">
        <i className="ri-image-line"></i>
        <input type="file" accept="image/*" onChange={handleBgUpload} style={{ display: "none" }} />
      </label>
      {loading ? (
        <div className="profile-loading">
          <div className="spinner guide"></div>
          <p>Loading profile...</p>
        </div>
      ) : (
        <div className="profile-card">
          {/* Artistic Title */}
          <h1 className="profile-art-title">{profile?.username || "About Me"}</h1>

          {/* Progress */}
          <div className="profile-progress">
            <div className="progress-label">
              <span>Profile Completion</span>
              <span>{progress}%</span>
            </div>
            <div className="progress-bar">
              <div className="progress-fill guide" style={{ width: `${progress}%` }}></div>
            </div>
          </div>

          {/* Bio Section */}
          {editingField === 'bio' ? (
            <div className="profile-bio-section editing">
              <span className="info-block-label">Bio</span>
              <textarea
                ref={(el) => { if (el) setTimeout(() => el.focus(), 200); }}
                className="info-block-input"
                value={inlineValue}
                onChange={(e) => setInlineValue(e.target.value)}
                rows={3}
              />
              <div className="info-block-actions">
                <button className="info-block-btn save" onClick={() => saveInlineEdit('bio')} title="Save">
                  <i className="ri-check-line"></i>
                </button>
                <button className="info-block-btn cancel" onClick={cancelInlineEdit} title="Cancel">
                  <i className="ri-close-line"></i>
                </button>
              </div>
            </div>
          ) : (
            <div className="profile-bio-section">
              <p>{profile?.bio || "No bio yet. Introduce yourself to attract more tourists!"}</p>
              <button className="info-block-edit-btn bio-edit-btn" onClick={() => startInlineEdit('bio')}>
                Edit
              </button>
            </div>
          )}

          {/* Guide Stats */}
          {guideProfile && (
            <div className="guide-stats-section">
              <div className="guide-stat-item">
                <span className="guide-stat-label">Rating</span>
                <div className="guide-stat-value">
                  {renderStars(guideProfile.averageRating || 0)}
                  <span className="guide-rating-number">{guideProfile.averageRating?.toFixed(1) || "0.0"}</span>
                  <span className="guide-review-count">({guideProfile.totalReviews || 0} reviews)</span>
                </div>
              </div>
              <div className="guide-stat-item">
                <span className="guide-stat-label">Region</span>
                <span className="guide-stat-value">{guideProfile.region || "Not set"}</span>
              </div>
              <div className="guide-stat-item">
                <span className="guide-stat-label">Languages</span>
                <span className="guide-stat-value">
                  {guideProfile.languages?.length > 0 ? guideProfile.languages.join(", ") : "Not set"}
                </span>
              </div>
              <div className="guide-stat-item">
                <span className="guide-stat-label">Availability</span>
                <span className={`guide-stat-value ${guideProfile.isAvailable ? 'available' : 'unavailable'}`}>
                  <i className={guideProfile.isAvailable ? "ri-checkbox-circle-line" : "ri-close-circle-line"}></i>
                  {guideProfile.isAvailable ? "Available" : "Unavailable"}
                </span>
              </div>
            </div>
          )}

          {/* Main Body: Left Info | Avatar | Right Info */}
          <div className="profile-showcase">
            <div className="showcase-left">
              <InfoBlock field="username" label="Guide Name" value={profile?.username} {...infoBlockProps} />
              <InfoBlock field="phone" label="Phone" value={profile?.phone} {...infoBlockProps} />
              <InfoBlock field="email" label="Email" value={profile?.email} editable={false} {...infoBlockProps} />
              <InfoBlock field="region" label="Region" value={guideProfile?.region} type="select" {...infoBlockProps} />
            </div>

            <div className="showcase-avatar-wrap">
              <img
                src={avatarUrl}
                alt="Guide Avatar"
                className="showcase-avatar"
              />
              <label htmlFor="guide-avatar-upload" className="showcase-avatar-overlay">
                <i className="ri-camera-line"></i>
                <span>Change Photo</span>
              </label>
              <input
                id="guide-avatar-upload"
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                style={{ display: "none" }}
              />
            </div>

            <div className="showcase-right">
              <InfoBlock field="role" label="Role" value="Tour Guide" editable={false} {...infoBlockProps} />
              <InfoBlock field="interests" label="Interests" value={profile?.interests} {...infoBlockProps} />
              <InfoBlock field="age" label="Age" value={profile?.age != null ? String(profile.age) : ""} type="number" {...infoBlockProps} />
              <InfoBlock field="languages" label="Languages" value={guideProfile?.languages?.join(" / ")} {...infoBlockProps} />
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="profile-actions-bottom">
            <button
              className={`action-btn-bottom primary ${isEditing ? 'active' : ''}`}
              onClick={() => { setIsEditing(!isEditing); setShowPassword(false); }}
            >
              <i className={isEditing ? "ri-close-line" : "ri-edit-line"}></i>
              {isEditing ? "Cancel" : "Edit All Profile"}
            </button>
            <button
              className={`action-btn-bottom secondary ${showPassword ? 'active' : ''}`}
              onClick={() => { setShowPassword(!showPassword); setIsEditing(false); }}
            >
              <i className={showPassword ? "ri-close-line" : "ri-lock-password-line"}></i>
              {showPassword ? "Cancel" : "Change Password"}
            </button>
          </div>

          {/* Edit All Form */}
          {isEditing && (
            <form onSubmit={handleUpdate} className="edit-form-modern">
              <div className="form-row">
                <div className="form-group-modern">
                  <label><i className="ri-user-line"></i> Guide Name</label>
                  <input
                    type="text"
                    value={editForm.username}
                    onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                    placeholder="Your name"
                  />
                </div>
                <div className="form-group-modern">
                  <label><i className="ri-phone-line"></i> Phone</label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value.replace(/\D/g, '') })}
                    placeholder="Your phone number"
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group-modern">
                  <label><i className="ri-map-pin-line"></i> Region</label>
                  <select
                    value={editForm.region}
                    onChange={(e) => setEditForm({ ...editForm, region: e.target.value })}
                  >
                    <option value="">Select region</option>
                    <option value="Queenstown">Queenstown</option>
                    <option value="Christchurch">Christchurch</option>
                    <option value="Wanaka">Wanaka</option>
                    <option value="Dunedin">Dunedin</option>
                    <option value="Te Anau">Te Anau</option>
                    <option value="Milford Sound">Milford Sound</option>
                    <option value="Kaikoura">Kaikoura</option>
                    <option value="Nelson">Nelson</option>
                    <option value="Franz Josef">Franz Josef</option>
                  </select>
                </div>
                <div className="form-group-modern">
                  <label><i className="ri-translate-2"></i> Languages</label>
                  <input
                    type="text"
                    value={editForm.languages}
                    onChange={(e) => setEditForm({ ...editForm, languages: e.target.value })}
                    placeholder="e.g. English, Mandarin, Japanese"
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group-modern">
                  <label><i className="ri-heart-line"></i> Interests</label>
                  <input
                    type="text"
                    value={editForm.interests}
                    onChange={(e) => setEditForm({ ...editForm, interests: e.target.value })}
                    placeholder="Your interests"
                  />
                </div>
                <div className="form-group-modern">
                  <label><i className="ri-cake-line"></i> Age</label>
                  <input
                    type="number"
                    value={editForm.age}
                    onChange={(e) => setEditForm({ ...editForm, age: e.target.value })}
                    placeholder="Your age"
                    min={1}
                    max={120}
                  />
                </div>
              </div>
              <div className="form-group-modern full">
                <label><i className="ri-article-line"></i> Bio</label>
                <textarea
                  value={editForm.bio}
                  onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                  placeholder="Introduce yourself to tourists..."
                  rows={3}
                />
              </div>
              <button type="submit" className="save-btn-modern guide">
                <i className="ri-save-line"></i> Save All Changes
              </button>
            </form>
          )}

          {/* Password Section */}
          {showPassword && (
            <div className="password-section-modern">
              <h4><i className="ri-lock-password-line"></i> Change Password</h4>
              <div className="form-row">
                <div className="form-group-modern">
                  <label>Current Password</label>
                  <input
                    type="password"
                    placeholder="Enter current password"
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                  />
                </div>
                <div className="form-group-modern">
                  <label>New Password</label>
                  <input
                    type="password"
                    placeholder="Enter new password"
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                  />
                </div>
              </div>
              <button onClick={handleChangePassword} className="save-btn-modern gray">
                <i className="ri-check-line"></i> Confirm Change
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GuideProfile;
