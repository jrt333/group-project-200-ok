import React, { useState, useContext, useEffect } from "react";
import { Col, Container, Row, Form, FormGroup, Button } from "reactstrap";
import { Link, useNavigate } from "react-router-dom";
import "../styles/Login.css";
import userIcon from "../assets/images/user.png";
import { AuthContext } from "../context/AuthContext";
import { BASE_URL } from "../utils/config";

const LOGIN_TYPING_LINES = ["Hi,Welcome to New Zealand!"];

const Login = () => {
  const [credentials, setCredentials] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [multiRoleOptions, setMultiRoleOptions] = useState(null);

  const [displayedText, setDisplayedText] = useState("");
  const [lineIndex, setLineIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);

  useEffect(() => {
    if (lineIndex >= LOGIN_TYPING_LINES.length) return;

    const currentLine = LOGIN_TYPING_LINES[lineIndex];

    if (charIndex < currentLine.length) {
      const timeout = setTimeout(() => {
        setDisplayedText((prev) => prev + currentLine[charIndex]);
        setCharIndex(charIndex + 1);
      }, 70);
      return () => clearTimeout(timeout);
    } else {
      const timeout = setTimeout(() => {
        setDisplayedText((prev) => prev + "\n");
        setLineIndex(lineIndex + 1);
        setCharIndex(0);
      }, 400);
      return () => clearTimeout(timeout);
    }
  }, [charIndex, lineIndex]);

  const { dispatch } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleChange = (e) => {
    const { id, value } = e.target;
    setCredentials((prev) => ({
      ...prev,
      [id]: value,
    }));
  };

  const doLogin = async (payload) => {
    dispatch({ type: "LOGIN_START" });
    setError(null);

    try {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const result = await res.json();

      if (!res.ok) {
        setError(result.message);
        dispatch({ type: "LOGIN_FAILURE", payload: result.message });
      } else if (result.multiRole) {
        setMultiRoleOptions(result.roles);
        dispatch({ type: "LOGIN_FAILURE", payload: null });
      } else {
        dispatch({ type: "LOGIN_SUCCESS", payload: result });
        setSuccess("Login successful!");
        setTimeout(() => {
          if (result.role === "tourist") {
            navigate("/");
          } else if (result.role === "guide") {
            navigate("/tour-guide/pending");
          } else {
            navigate("/");
          }
        }, 1000);
      }
    } catch (err) {
      setError("An error occurred while logging in.");
      dispatch({ type: "LOGIN_FAILURE", payload: err.message });
    }
  };

  const handleClick = async (e) => {
    e.preventDefault();
    setError(null);

    if (!credentials.email.trim()) {
      setError("Please enter your email or username");
      return;
    }
    if (!credentials.password) {
      setError("Please enter your password");
      return;
    }

    await doLogin(credentials);
  };

  const selectRole = async (role) => {
    setMultiRoleOptions(null);
    await doLogin({ ...credentials, role });
  };

  return (
    <section className="login-page">
      <Container>
        <Row>
          <Col lg="10" className="m-auto">
            <div className="login__container">
              <div className="login__left">
                <h1 className="typing-text">
                  {displayedText}
                  <span className="cursor">|</span>
                </h1>
              </div>

              <div className="login__form">
                <div className="user">
                  <img src={userIcon} alt="" />
                </div>

                <h2>Login</h2>

                {error && <div className="alert alert-danger">{error}</div>}
                {success && <div className="alert alert-success">{success}</div>}

                {!multiRoleOptions ? (
                  <Form onSubmit={handleClick}>
                    <FormGroup>
                      <input
                        type="text"
                        placeholder="Email or Username"
                        id="email"
                        onChange={handleChange}
                      />
                    </FormGroup>

                    <FormGroup>
                      <div className="password__input">
                        <input
                          type={showPassword ? "text" : "password"}
                          placeholder="Password"
                          id="password"
                          onChange={handleChange}
                        />
                        <i
                          className={`ri-eye-line${showPassword ? "-slash" : ""}`}
                          onClick={() => setShowPassword(!showPassword)}
                        ></i>
                      </div>
                    </FormGroup>

                    <Button className="auth__btn" type="submit">
                      Login
                    </Button>
                  </Form>
                ) : (
                  <div className="role-selection">
                    <p className="role-selection-title">
                      Multiple accounts found. Please select:
                    </p>
                    {multiRoleOptions.map((opt) => (
                      <div
                        key={opt.role}
                        className="role-card"
                        onClick={() => selectRole(opt.role)}
                      >
                        <img
                          src={
                            opt.photo
                              ? opt.photo
                              : `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                  opt.username || "U"
                                )}&background=random`
                          }
                          alt={opt.role}
                          className="role-card-avatar"
                        />
                        <div className="role-card-info">
                          <span className="role-card-name">{opt.username}</span>
                          <span className="role-card-role">
                            {opt.role === "tourist" ? "Tourist" : "Tour Guide"}
                          </span>
                        </div>
                        <i className="ri-arrow-right-s-line"></i>
                      </div>
                    ))}
                    <button
                      className="role-back-btn"
                      onClick={() => setMultiRoleOptions(null)}
                    >
                      Back
                    </button>
                  </div>
                )}

                {!multiRoleOptions && (
                  <p>
                    Don't have an account?{" "}
                    <Link to="/register">Register</Link>
                  </p>
                )}
              </div>
            </div>
          </Col>
        </Row>
      </Container>
    </section>
  );
};

export default Login;
