import React, { useState, useContext, useEffect } from "react";
import { Container, Row, Col, Form, FormGroup, Button } from "reactstrap";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import "../styles/Login.css";
import userIcon from "../assets/images/user.png";
import { AuthContext } from "../context/AuthContext";
import { BASE_URL } from "../utils/config";

const REGISTER_TYPING_LINES = ["Hi,", "Create your account"];

const Register = () => {
  const [searchParams] = useSearchParams();
  const preselectRole = searchParams.get("preselect");

  const [credentials, setCredentials] = useState({
    username: "",
    email: "",
    password: "",
    role: preselectRole === "guide" || preselectRole === "tourist" ? preselectRole : "tourist",
    photo: "",
  });

  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [isEmailValid, setIsEmailValid] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState(null);

  const [displayedText, setDisplayedText] = useState("");
  const [lineIndex, setLineIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);

  useEffect(() => {
    if (lineIndex >= REGISTER_TYPING_LINES.length) return;

    const currentLine = REGISTER_TYPING_LINES[lineIndex];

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

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please upload an image file");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Image size should be less than 2MB");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setCredentials((prev) => ({ ...prev, photo: reader.result }));
      setPreviewPhoto(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const validateEmail = (email) => {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email);
  };

  const handleEmailChange = (e) => {
    const { value } = e.target;
    setIsEmailValid(validateEmail(value));
    handleChange(e);
  };

  const handleClick = async (e) => {
    e.preventDefault();

    dispatch({ type: "REGISTER_START" });
    setError(null);
    setIsEmailValid(true);

    try {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(credentials),
      });

      const result = await res.json();

      if (!res.ok) {
        setError(result.message);
        dispatch({ type: "REGISTER_FAILURE", payload: result.message });
      } else {
        setSuccess("Registration successful!");
        dispatch({ type: "REGISTER_SUCCESS", payload: result });

        setTimeout(() => {
          navigate("/login");
        }, 1000);
      }
    } catch (err) {
      setError("An error occurred while registering.");
      dispatch({ type: "REGISTER_FAILURE", payload: err.message });
    }
  };

  const avatarPreview = previewPhoto
    ? previewPhoto
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(credentials.username || "U")}&background=random`;

  return (
    <section>
      <Container>
        <Row>
          <Col lg="10" className="m-auto">
            <div className="login__container">
              {/* 左侧打字 */}
              <div className="login__left">
                <h1 className="typing-text">
                  {displayedText}
                  <span className="cursor">|</span>
                </h1>
              </div>

              {/* 右侧表单 */}
              <div className="login__form">
                <div className="user">
                  <img src={userIcon} alt="" />
                </div>

                <h2>Register</h2>

                {error && <div className="alert alert-danger">{error}</div>}
                {success && <div className="alert alert-success">{success}</div>}

                <Form onSubmit={handleClick}>
                  {/* 头像上传（可选） */}
                  <FormGroup>
                    <div className="register-avatar-section">
                      <img src={avatarPreview} alt="avatar preview" className="register-avatar-preview" />
                      <label htmlFor="register-photo" className="register-avatar-upload">
                        <i className="ri-camera-line"></i> Upload Photo (Optional)
                      </label>
                      <input
                        id="register-photo"
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoChange}
                        style={{ display: "none" }}
                      />
                    </div>
                  </FormGroup>

                  <FormGroup>
                    <input
                      type="text"
                      placeholder="Username"
                      required
                      id="username"
                      onChange={handleChange}
                    />
                  </FormGroup>

                  <FormGroup>
                    <input
                      type="email"
                      placeholder="Email"
                      required
                      id="email"
                      onChange={handleEmailChange}
                    />
                    {!isEmailValid && (
                      <div className="alert alert-danger">
                        Please enter a valid email
                      </div>
                    )}
                  </FormGroup>

                  <FormGroup>
                    <div className="password__input">
                      <input
                        type={showPassword ? "text" : "password"}
                        placeholder="Password"
                        required
                        id="password"
                        onChange={handleChange}
                      />
                      <i
                        className={`ri-eye-line${showPassword ? "-slash" : ""}`}
                        onClick={() => setShowPassword(!showPassword)}
                      ></i>
                    </div>
                  </FormGroup>

                  <FormGroup>
                    <div className="role-selector">
                      <label className="role-label">I am a:</label>
                      <div className="role-options">
                        <button
                          type="button"
                          className={`role-btn ${credentials.role === "tourist" ? "active" : ""}`}
                          onClick={() =>
                            setCredentials((prev) => ({ ...prev, role: "tourist" }))
                          }
                        >
                          Tourist
                        </button>
                        <button
                          type="button"
                          className={`role-btn ${credentials.role === "guide" ? "active" : ""}`}
                          onClick={() =>
                            setCredentials((prev) => ({ ...prev, role: "guide" }))
                          }
                        >
                          Tour Guide
                        </button>
                      </div>
                    </div>
                  </FormGroup>

                  <Button className="auth__btn" type="submit">
                    Create Account
                  </Button>
                </Form>

                <p>
                  Already have an account?{" "}
                  <Link to="/login">Login</Link>
                </p>
              </div>
            </div>
          </Col>
        </Row>
      </Container>
    </section>
  );
};

export default Register;
