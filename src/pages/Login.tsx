// @ts-nocheck
import React, { useState, useEffect } from "react";
import { LoadingOverlay } from "../components/LoadingOverlay";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { SkipForward, Eye, EyeOff, Server, ArrowRight, CheckCircle2 } from "lucide-react";
import gsap from "gsap";
import axios from "axios";
import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import CaptchaModal from "../components/CaptchaModal";
import "./Login.css";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const location = useLocation();
  const { login } = useAuth();

  const {
    panelName, panelLogo, enableLoginAnimation, enableRegistration,
    enableGoogleLogin, firebaseApiKey, firebaseAuthDomain, firebaseProjectId,
    firebaseStorageBucket, firebaseMessagingSenderId, firebaseAppId, addons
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

  const isAntibotEnabled = addons?.antibot?.enabled && addons.antibot.targetPages?.includes("login");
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

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAntibotEnabled && !captchaCompleted) {
      setError("Please complete the security verification first.");
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const res = await axios.post("/api/auth/login", { username, password });
      login(res.data.token, res.data.user);
      navigate("/");
    } catch (err: any) {
      const apiErr = err?.response?.data?.error;
      const httpErr = err?.response ? `Login failed (HTTP ${err.response.status})` : null;
      setError(apiErr || httpErr || err?.message || "Login failed");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!firebaseApiKey || !firebaseProjectId) {
      setError("Firebase Google Login is not configured by administrator yet.");
      return;
    }
    setIsLoading(true);
    setError("");

    try {
      const fbConfig = {
        apiKey: firebaseApiKey,
        authDomain: firebaseAuthDomain,
        projectId: firebaseProjectId,
        storageBucket: firebaseStorageBucket,
        messagingSenderId: firebaseMessagingSenderId,
        appId: firebaseAppId
      };

      const app = getApps().length === 0 ? initializeApp(fbConfig) : getApp();
      const auth = getAuth(app);
      const provider = new GoogleAuthProvider();

      const result = await signInWithPopup(auth, provider);
      const googleUser = result.user;

      if (!googleUser.email) {
        throw new Error("No email associated with this Google account");
      }

      const res = await axios.post("/api/auth/google", {
        email: googleUser.email,
        googleId: googleUser.uid,
        name: googleUser.displayName || "",
        photoURL: googleUser.photoURL || ""
      });

      login(res.data.token, res.data.user);
      navigate("/");
    } catch (err: any) {
      console.error("Google Auth Error:", err);
      if (err.code === "auth/popup-closed-by-user") {
        setError("Google Login popup was closed before completing.");
      } else if (err.code === "auth/unauthorized-domain") {
        setError("This domain is not authorized in Firebase Console -> Auth settings -> Authorized Domains.");
      } else if (err.code === "auth/too-many-requests" || err.response?.status === 429 || err.message?.includes("429")) {
        setError("Too many login requests. Please wait a minute and try again.");
      } else {
        setError(err.response?.data?.error || err.message || "Google Authentication failed. Please check your Firebase configuration.");
      }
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

      <div className="login-card">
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
          <h1 className="login-title">{panelName || "Nova Panel"}</h1>
          <p className="login-subtitle">Sign in to manage your servers</p>
        </div>

        <form onSubmit={handleLogin} className="login-form">
          {error && <div className="login-error">{error}</div>}

          <div className="auth-field">
            <label htmlFor="login-username" className="auth-label">Username</label>
            <div className="input-group">
              <i className="ri-user-line input-icon"></i>
              <input
                id="login-username"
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
            <label htmlFor="login-password" className="auth-label">Password</label>
            <div className="input-group">
              <i className="ri-lock-line input-icon"></i>
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                name="password"
                required
                autoComplete="current-password"
                placeholder="Enter password"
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
            <span>{isLoading ? "Signing in..." : "Sign in"}</span>
            {!isLoading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        {enableGoogleLogin && (
          <div>
            <div className="auth-divider">
              <div className="auth-divider-line" />
              <span className="auth-divider-text">or</span>
              <div className="auth-divider-line" />
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isLoading}
              className="auth-secondary-btn"
            >
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.3 9 5 12 5z"/>
                <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z"/>
                <path fill="#FBBC05" d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15s.7 5.3 1.9 7.7l3.7-2.9z"/>
                <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.3-6.4-5.2L1.9 16C3.7 19.7 7.5 22.3 12 23z"/>
              </svg>
              <span>Continue with Google</span>
            </button>
          </div>
        )}

        {enableRegistration !== false && (
          <div className="auth-footer">
            Don't have an account?{" "}
            <Link
              to="/register"
              state={{ skipIntro: true }}
              onClick={() => {
                try {
                  sessionStorage.setItem("auth_intro_seen", "true");
                  localStorage.setItem("auth_intro_seen", "true");
                } catch (e) {}
              }}
              className="auth-footer-link"
            >
              Create account
            </Link>
          </div>
        )}
      </div>

      {showCaptcha && (
        <CaptchaModal
          mode={addons?.antibot?.captchaMode || "Random"}
          onSuccess={() => { setCaptchaCompleted(true); setShowCaptcha(false); }}
          onClose={() => setShowCaptcha(false)}
        />
      )}

      {isLoading && <LoadingOverlay message="Signing in..." />}
    </div>
  );
}
