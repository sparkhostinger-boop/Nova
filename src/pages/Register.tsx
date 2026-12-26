// @ts-nocheck
import React, { useState, useEffect } from "react";
import { LoadingOverlay } from "../components/LoadingOverlay";
import { useSettings } from "../context/SettingsContext";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { SkipForward, Eye, EyeOff, Server, ArrowRight, CheckCircle2 } from "lucide-react";
import gsap from "gsap";
import axios from "axios";
import CaptchaModal from "../components/CaptchaModal";
import "./Login.css";

export default function Register() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const location = useLocation();

  const {
    panelName, panelLogo, enableLoginAnimation, enableRegistration, addons
  } = useSettings();

  const hasSeenIntro = (() => {
    try {
      if (enableLoginAnimation === false) return true;
      if (location.state?.skipIntro) {
        localStorage.setItem("auth_intro_seen", "true");
        sessionStorage.setItem("auth_intro_seen", "true");
        return true;
      }
      return (
        sessionStorage.getItem("auth_intro_seen") === "true" ||
        localStorage.getItem("auth_intro_seen") === "true"
      );
    } catch (e) {
      return false;
    }
  })();

  const [introDone, setIntroDone] = useState(hasSeenIntro);
  const videoRef = React.useRef<HTMLVideoElement>(null);

  const navigate = useNavigate();

  const isAntibotEnabled = addons?.antibot?.enabled && addons.antibot.targetPages?.includes("register");
  const [captchaCompleted, setCaptchaCompleted] = useState(false);
  const [showCaptcha, setShowCaptcha] = useState(false);

  useEffect(() => {
    let ctx = gsap.context(() => {
      if (hasSeenIntro) {
        gsap.set(".login-card", { autoAlpha: 1, scale: 1, rotationX: 0, y: 0 });
      } else {
        gsap.set(".login-card", { autoAlpha: 0, scale: 0.94, y: 24 });
      }
    });
    return () => ctx.revert();
  }, [hasSeenIntro]);

  useEffect(() => {
    if (videoRef.current) {
      if (introDone) {
        videoRef.current.loop = true;
      }
      videoRef.current.play().catch((err) => {
        console.warn("Video autoplay prevented or failed:", err);
      });
    }
  }, [introDone]);

  useEffect(() => {
    if (introDone) {
      try {
        sessionStorage.setItem("auth_intro_seen", "true");
        localStorage.setItem("auth_intro_seen", "true");
      } catch (e) {}
      gsap.to(".login-card", {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        rotationX: 0,
        duration: hasSeenIntro ? 0.25 : 0.7,
        ease: "power3.out"
      });
      if (videoRef.current) {
        videoRef.current.loop = true;
        videoRef.current.play().catch(() => {});
      }
    }
  }, [introDone, hasSeenIntro]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!introDone) return;
    const x = (e.clientX / window.innerWidth - 0.5) * 2;
    const y = (e.clientY / window.innerHeight - 0.5) * 2;

    gsap.to(".login-card", {
      x: x * 4,
      y: y * 4,
      duration: 0.9,
      ease: "power2.out",
      overwrite: "auto"
    });
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (isAntibotEnabled && !captchaCompleted) {
      setError("Please complete the security verification first.");
      return;
    }

    if (enableRegistration === false) {
      setError("Registration is currently disabled by the administrator.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setIsLoading(true);
    try {
      await axios.post("/api/auth/register", { username, email, password, confirmPassword });
      setSuccess("Account created successfully. Redirecting to login...");
      try {
        sessionStorage.setItem("auth_intro_seen", "true");
        localStorage.setItem("auth_intro_seen", "true");
      } catch (e) {}
      setTimeout(() => navigate("/login", { state: { skipIntro: true } }), 1100);
    } catch (err: any) {
      setError(err.response?.data?.error || "Registration failed.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="desert-wrapper" onMouseMove={handleMouseMove}>
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        src="/loginregister.mp4"
        onEnded={() => setIntroDone(true)}
        onError={() => setIntroDone(true)}
        className="fixed inset-0 w-full h-full object-cover z-0"
      />
      <div className={`auth-scrim ${introDone ? "auth-scrim--active" : ""}`} />
      <div className="auth-grid" />

      {!introDone && (
        <button
          type="button"
          onClick={() => setIntroDone(true)}
          className="skip-video-corner-btn"
          title="Skip intro video"
        >
          <SkipForward className="w-4 h-4 text-zinc-200" />
          <span>Skip Video</span>
        </button>
      )}

      <div className="login-card login-card--wide">
        <div className="auth-header">
          {panelLogo ? (
            <img
              src={panelLogo}
              alt={panelName || "Nova Panel"}
              className="w-11 h-11 rounded-xl object-cover mb-4 border border-white/10"
            />
          ) : (
            <div className="auth-brand-mark">
              <Server className="w-5 h-5" />
            </div>
          )}
          <h1 className="login-title">Create your account</h1>
          <p className="login-subtitle">Get started with {panelName || "Nova Panel"}</p>
        </div>

        <form onSubmit={handleRegister} className="login-form">
          {error && <div className="login-error">{error}</div>}
          {success && <div className="login-success">{success}</div>}

          <div className="auth-grid-fields">
            <div className="auth-field">
              <label htmlFor="register-username" className="auth-label">Username</label>
              <div className="input-group">
                <i className="ri-user-line input-icon"></i>
                <input
                  id="register-username"
                  type="text"
                  name="username"
                  required
                  autoComplete="username"
                  placeholder="Enter username"
                  className="login-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="register-email" className="auth-label">Email address</label>
              <div className="input-group">
                <i className="ri-mail-line input-icon"></i>
                <input
                  id="register-email"
                  type="email"
                  name="email"
                  required
                  autoComplete="email"
                  placeholder="name@example.com"
                  className="login-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="register-password" className="auth-label">Password</label>
              <div className="input-group">
                <i className="ri-lock-line input-icon"></i>
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  required
                  autoComplete="new-password"
                  placeholder="Minimum 6 characters"
                  className="login-input login-input--with-toggle"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="input-toggle-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="register-confirm-password" className="auth-label">Confirm password</label>
              <div className="input-group">
                <i className="ri-lock-check-line input-icon"></i>
                <input
                  id="register-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  name="confirmPassword"
                  required
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  className="login-input login-input--with-toggle"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="input-toggle-btn"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {isAntibotEnabled && !captchaCompleted && (
            <div className="auth-captcha-box">
              <span className="text-sm text-zinc-300">Complete the security check to continue</span>
              <button
                type="button"
                onClick={() => setShowCaptcha(true)}
                className="auth-captcha-btn"
              >
                Verify
              </button>
            </div>
          )}

          {isAntibotEnabled && captchaCompleted && (
            <div className="login-success flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Security verification complete</span>
            </div>
          )}

          <button
            type="submit"
            className="login-button"
            disabled={isLoading || (isAntibotEnabled && !captchaCompleted)}
          >
            <span>{isLoading ? "Creating account..." : "Create account"}</span>
            {!isLoading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        <div className="auth-footer">
          Already have an account?{" "}
          <Link
            to="/login"
            state={{ skipIntro: true }}
            onClick={() => {
              try {
                sessionStorage.setItem("auth_intro_seen", "true");
                localStorage.setItem("auth_intro_seen", "true");
              } catch (e) {}
            }}
            className="auth-footer-link"
          >
            Sign in
          </Link>
        </div>
      </div>

      {showCaptcha && (
        <CaptchaModal
          mode={addons?.antibot?.captchaMode || "Random"}
          onSuccess={() => { setCaptchaCompleted(true); setShowCaptcha(false); }}
          onClose={() => setShowCaptcha(false)}
        />
      )}

      {isLoading && <LoadingOverlay message="Creating account..." />}
    </div>
  );
}
