import React, { useRef, useEffect, useContext, useState } from "react";
import { Container } from "reactstrap";
import { NavLink, Link, useNavigate, useLocation } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext";
import { BASE_URL } from "../../utils/config";
import { resolveUserAvatarUrl } from "../../utils/avatarUrl";
import "./header.css";

const touristLinks = [
  { path: "/", display: "Home" },
  { path: "/itinerary/history", display: "History" },
    { path: "/landing", display: "Introduction" },
  { path: "/contact", display: "Contact" },
];

const guideLinks = [
  { path: "/tour-guide/pending", display: "Pending" },
  { path: "/tour-guide/in-progress", display: "InProgress" },
  { path: "/tour-guide/completed", display: "Completed" },
];

const publicLinks = [
  { path: "/", display: "Home" },
  
  { path: "/landing", display: "Introduction" },

];

const Header = () => {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [switchStep, setSwitchStep] = useState("confirm");
  const [switchPassword, setSwitchPassword] = useState("");
  const [switchLoading, setSwitchLoading] = useState(false);
  const [switchError, setSwitchError] = useState(null);

  const headerRef = useRef(null);
  const userMenuRef = useRef(null);

  const { user, accounts, dispatch } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  const logout = () => {
    setUserMenuOpen(false);
    localStorage.removeItem("user");
    localStorage.removeItem("travel_accounts");
    localStorage.removeItem("travel_active_role");

    dispatch({ type: "LOGOUT" });
    navigate("/login", { replace: true });
  };

  const getNavLinks = () => {
    if (!user) return publicLinks;
    if (user.role === "guide") return guideLinks;
    return touristLinks;
  };

  const goToProfile = () => {
    setUserMenuOpen(false);

    if (!user) return;

    if (user.role === "tourist") {
      navigate("/profile");
    } else {
      navigate("/guide/profile");
    }
  };

  const switchRole = () => {
    setUserMenuOpen(false);

    const otherRole = user?.role === "tourist" ? "guide" : "tourist";

    if (accounts?.[otherRole]) {
      dispatch({ type: "SWITCH_ROLE", payload: otherRole });

      if (otherRole === "tourist") {
        navigate("/");
      } else {
        navigate("/tour-guide/pending");
      }

      return;
    }

    setSwitchStep("confirm");
    setSwitchPassword("");
    setSwitchError(null);
    setShowSwitchModal(true);
  };

  const confirmSwitch = async () => {
    setSwitchStep("checking");

    const otherRole = user?.role === "tourist" ? "guide" : "tourist";

    try {
      const res = await fetch(`${BASE_URL}/auth/check-roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email }),
      });

      const data = await res.json();
      const hasOtherRole = data.roles?.some((r) => r.role === otherRole);

      if (hasOtherRole) {
        setSwitchStep("login");
      } else {
        setSwitchStep("register");
      }
    } catch {
      setSwitchError("Failed to check account. Please try again.");
      setSwitchStep("confirm");
    }
  };

  const handleSwitchLogin = async (e) => {
    e.preventDefault();

    setSwitchLoading(true);
    setSwitchError(null);

    const otherRole = user?.role === "tourist" ? "guide" : "tourist";

    try {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: user.email,
          password: switchPassword,
          role: otherRole,
        }),
      });

      const result = await res.json();

      if (!res.ok) {
        setSwitchError(result.message || "Login failed");
      } else {
        dispatch({ type: "LOGIN_SUCCESS", payload: result });
        setShowSwitchModal(false);
        setSwitchPassword("");

        if (result.role === "tourist") {
          navigate("/");
        } else {
          navigate("/tour-guide/pending");
        }
      }
    } catch {
      setSwitchError("An error occurred");
    } finally {
      setSwitchLoading(false);
    }
  };

  const goToRegister = () => {
    setShowSwitchModal(false);

    const otherRole = user?.role === "tourist" ? "guide" : "tourist";

    navigate(`/register?preselect=${otherRole}`);
  };

  const closeModal = () => {
    setShowSwitchModal(false);
    setSwitchStep("confirm");
    setSwitchPassword("");
    setSwitchError(null);
  };

  const avatarUrl = resolveUserAvatarUrl(user?.username, user?.photo);

  const switchRoleText =
    user?.role === "tourist" ? "Switch to Guide" : "Switch to Tourist";

  const switchRoleTarget =
    user?.role === "tourist" ? "Guide" : "Tourist";

  const isProfilePage =
    location.pathname === "/profile" || location.pathname === "/guide/profile";

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    setUserMenuOpen(false);
  }, [location.pathname]);

  return (
    <>
      <header
        className={`header ${isProfilePage ? "header-solid-bg" : ""}`}
        ref={headerRef}
      >
        <Container>
          <div className="nav__wrapper">
            <div className="logo">
              <Link to="/"></Link>
            </div>

            <div className="navigation">
              <ul className="menu nav__left d-flex align-items-center gap-4">
                {getNavLinks().map((item, index) => (
                  <li className="nav__item" key={index}>
                    <NavLink
                      to={item.path}
                      end
                      className={(navClass) =>
                        navClass.isActive ? "active__link" : ""
                      }
                    >
                      {item.display}
                    </NavLink>
                  </li>
                ))}
              </ul>

              {!user && (
                <div className="nav__auth">
                  <NavLink
                    to="/login"
                    className={(navClass) =>
                      navClass.isActive
                        ? "login__link active__link"
                        : "login__link"
                    }
                  >
                    Login
                  </NavLink>

                  <NavLink
                    to="/register"
                    className={(navClass) =>
                      navClass.isActive
                        ? "register__link register__link--active"
                        : "register__link"
                    }
                  >
                    Register
                  </NavLink>
                </div>
              )}
            </div>

            <div className="nav__right">
              {user && (
                <div className="user-menu-wrap" ref={userMenuRef}>
                  <div
                    className="user-menu-trigger"
                    onClick={() => setUserMenuOpen(!userMenuOpen)}
                  >
                    <img
                      src={avatarUrl}
                      alt="avatar"
                      className="user-avatar-small"
                    />

                    <span className="user-name">
                      {user.username.charAt(0).toUpperCase() +
                        user.username.slice(1)}
                    </span>

                    <i
                      className={`ri-arrow-down-s-line user-menu-arrow ${
                        userMenuOpen ? "open" : ""
                      }`}
                    ></i>
                  </div>

                  {userMenuOpen && (
                    <div className="user-dropdown">
                      <div className="dropdown-item" onClick={goToProfile}>
                        Personal Profile
                      </div>

                      <div
                        className="dropdown-item switch-role"
                        onClick={switchRole}
                      >
                        {switchRoleText}
                      </div>

                      <div className="dropdown-divider"></div>

                      <div className="dropdown-item logout" onClick={logout}>
                        Logout
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </Container>
      </header>

      {showSwitchModal && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            {switchStep === "confirm" && (
              <>
                <div className="modal-icon">
                  <i className="ri-exchange-line"></i>
                </div>

                <h3>Switch to {switchRoleTarget}</h3>

                <p>Do you want to switch to your {switchRoleTarget} account?</p>

                {switchError && <p className="modal-error">{switchError}</p>}

                <div className="modal-actions">
                  <button className="modal-btn secondary" onClick={closeModal}>
                    Cancel
                  </button>

                  <button className="modal-btn primary" onClick={confirmSwitch}>
                    Continue
                  </button>
                </div>
              </>
            )}

            {switchStep === "checking" && (
              <>
                <div className="modal-icon">
                  <i className="ri-loader-4-line"></i>
                </div>

                <h3>Checking account...</h3>

                <p>Please wait.</p>
              </>
            )}

            {switchStep === "login" && (
              <>
                <div className="modal-icon">
                  <i className="ri-lock-password-line"></i>
                </div>

                <h3>Login as {switchRoleTarget}</h3>

                <p>Please enter your password to continue.</p>

                <form onSubmit={handleSwitchLogin} className="switch-login-form">
                  <input
                    type="password"
                    placeholder="Password"
                    value={switchPassword}
                    onChange={(e) => setSwitchPassword(e.target.value)}
                    required
                    className="switch-login-input"
                  />

                  {switchError && <p className="modal-error">{switchError}</p>}

                  <div className="modal-actions">
                    <button
                      type="button"
                      className="modal-btn secondary"
                      onClick={closeModal}
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      className="modal-btn primary"
                      disabled={switchLoading}
                    >
                      {switchLoading ? "Logging in..." : "Login"}
                    </button>
                  </div>
                </form>
              </>
            )}

            {switchStep === "register" && (
              <>
                <div
                  className="modal-icon"
                  style={{ background: "#fef3c7", color: "#d97706" }}
                >
                  <i className="ri-information-line"></i>
                </div>

                <h3>No {switchRoleTarget} Account</h3>

                <p>
                  You don't have a {switchRoleTarget} account yet. Would you
                  like to register one?
                </p>

                <div className="modal-actions">
                  <button className="modal-btn secondary" onClick={closeModal}>
                    Cancel
                  </button>

                  <button className="modal-btn primary" onClick={goToRegister}>
                    Register
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default Header;
