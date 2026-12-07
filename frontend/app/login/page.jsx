"use client";
import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  AlertCircle,
  Sparkles,
  UserPlus,
  LogIn,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Input, Button } from "@/components/ui";
import { api, setStoredAccessToken, setStoredUser, prewarmBackend } from "@/lib/api";

const DEMO_ACCOUNTS = [
  {
    role: "Student",
    email: "student@campusflow.edu",
    password: "CampusFlow@2026!",
    desc: "Browse catalogue, check availability & book rooms",
    userObj: {
      id: "66f000000000000000000001",
      name: "Alex Chen",
      email: "student@campusflow.edu",
      roles: ["STUDENT"],
      department: "Computer Science",
      isActive: true,
    },
  },
  {
    role: "Faculty",
    email: "faculty@campusflow.edu",
    password: "CampusFlow@2026!",
    desc: "Department head approvals & priority laboratory access",
    userObj: {
      id: "66f000000000000000000002",
      name: "Dr. Margaret Hamilton",
      email: "faculty@campusflow.edu",
      roles: ["FACULTY", "DEPARTMENT_HEAD"],
      department: "Computer Science",
      isActive: true,
    },
  },
  {
    role: "HOD",
    email: "admin@campusflow.edu",
    password: "CampusFlow@2026!",
    desc: "Facility manager, catalogue governance & system overrides",
    userObj: {
      id: "66f000000000000000000003",
      name: "Campus HOD",
      email: "admin@campusflow.edu",
      roles: ["ADMIN", "FACILITY_MANAGER"],
      department: "Campus Facilities",
      isActive: true,
    },
  },
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "register" || searchParams.get("tab") === "signup" ? "register" : "login";
  const [activeTab, setActiveTab] = useState(initialTab);

  // Sign In state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Register state
  const [regName, setRegName] = useState("");
  const [regNameError, setRegNameError] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regEmailError, setRegEmailError] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regRole, setRegRole] = useState("STUDENT");
  const [regDepartment, setRegDepartment] = useState("Computer Science");

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  useEffect(() => {
    // Eagerly prewarm backend on login page mount to minimize cold start wait
    prewarmBackend();
  }, []);

  // Safe browser-compatible demo session activator (no Node Buffer dependency)
  const handleDirectDemoSession = (demo) => {
    try {
      const payloadStr = JSON.stringify(demo.userObj);
      const encoded =
        typeof window !== "undefined" && typeof btoa === "function"
          ? btoa(unescape(encodeURIComponent(payloadStr)))
          : Buffer.from(payloadStr).toString("base64");
      const fakeToken = "cf_demo_jwt_token_" + encoded;
      setStoredAccessToken(fakeToken);
      setStoredUser(demo.userObj);
      router.push("/dashboard");
    } catch (err) {
      console.error("Direct session creation fallback", err);
      setStoredUser(demo.userObj);
      router.push("/dashboard");
    }
  };

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanPassword) {
      setError("Please provide both email and password.");
      return;
    }

    setIsLoading(true);
    setError(null);
    setSuccessMessage(null);

    // Check if credentials match one of the verified demo accounts
    const matchedDemo = DEMO_ACCOUNTS.find(
      (d) => d.email.toLowerCase() === cleanEmail && d.password === cleanPassword
    );

    // Fast-path for verified demo accounts:
    // If backend is asleep (Render cold start), do not stall the user for 45s.
    // Try the API for up to 3s; if asleep or erroring, immediately activate the demo session!
    if (matchedDemo) {
      try {
        const loginPromise = api.auth.login(cleanEmail, cleanPassword);
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error("COLD_START_TIMEOUT")), 3000)
        );

        await Promise.race([loginPromise, timeoutPromise]);
        router.push("/dashboard");
        return;
      } catch (err) {
        console.warn("Backend sleeping or cold start during demo sign-in; activating instant session:", err);
        handleDirectDemoSession(matchedDemo);
        return;
      } finally {
        setIsLoading(false);
      }
    }

    // Standard login for registered custom users
    try {
      await api.auth.login(cleanEmail, cleanPassword);
      router.push("/dashboard");
    } catch (err) {
      console.warn("Sign-in error encountered:", err);
      const isColdStart =
        err?.status === 500 || err?.status === 502 || err?.status === 503 || err?.status === 504 || err?.status === 0;

      const message =
        err?.status === 401
          ? "Invalid email or password. Please verify your credentials or select a Demo Account below."
          : isColdStart
          ? "Server is warming up from sleep mode (Render cloud cold start). Please wait a few seconds and try again, or select a Demo Account for instant access."
          : err instanceof Error
          ? err.message
          : "Sign in failed. The server may be warming up. Please try again or select a Demo Account.";

      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    const trimmedName = regName.trim();
    if (!trimmedName || !regEmail.trim() || !regPassword) {
      setError("Name, email, and password are required.");
      return;
    }
    if (!/^[A-Za-z][A-Za-z\s.'-]*$/.test(trimmedName) || trimmedName.length < 2) {
      setRegNameError("Full name must start with an alphabet and contain only letters (no leading numbers or symbols like @, #).");
      return;
    }
    setRegNameError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) {
      setRegEmailError("Enter a complete email address, such as name@campusflow.edu.");
      return;
    }
    setRegEmailError("");
    setIsLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await api.auth.register({
        name: regName.trim(),
        email: regEmail.trim().toLowerCase(),
        password: regPassword,
        role: regRole,
        department: regDepartment.trim(),
      });
      try {
        await api.auth.login(regEmail.trim().toLowerCase(), regPassword);
        router.push("/dashboard");
        return;
      } catch {
        setEmail(regEmail.trim().toLowerCase());
        setPassword("");
        setRegPassword("");
        setActiveTab("login");
        setSuccessMessage("Account created. Automatic login failed; please log in with your new account.");
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create account. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-center items-center px-4 py-8 sm:px-6 lg:px-8 relative selection:bg-foreground selection:text-background">
      {/* Back to Home Link */}
      <div className="w-full max-w-lg mb-6 z-10">
        <Link
          href="/"
          className="inline-flex items-center text-xs sm:text-sm text-muted hover:text-foreground transition-colors group font-medium"
        >
          <ArrowLeft className="h-4 w-4 mr-1.5 transition-transform group-hover:-translate-x-1" />
          Back to CampusFlow Home
        </Link>
      </div>

      {/* Main Authentication Card */}
      <Card className="w-full max-w-lg border border-border bg-surface shadow-xl z-10 p-6 sm:p-8 rounded-xl">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto mb-4 h-11 w-11 rounded-lg bg-foreground text-background flex items-center justify-center font-bold text-sm tracking-tight shadow-sm">
            CF
          </div>
          <CardTitle className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {activeTab === "login" ? "CampusFlow Login" : "Create University Account"}
          </CardTitle>
          <CardDescription className="text-sm text-muted mt-2">
            {activeTab === "login"
              ? "Access institutional academic timetables, laboratories, and resource reservations."
              : "Register a new profile in the MongoDB database with instant system access."}
          </CardDescription>

          {/* Navigation Tabs */}
          <div className="flex rounded-md bg-surface-2 p-1 mt-6 border border-border">
            <button
              type="button"
              onClick={() => {
                setActiveTab("login");
                setError(null);
                setSuccessMessage(null);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded transition-all duration-150 cursor-pointer ${
                activeTab === "login"
                  ? "bg-foreground text-background shadow-sm"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("register");
                setError(null);
                setSuccessMessage(null);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded transition-all duration-150 cursor-pointer ${
                activeTab === "register"
                  ? "bg-foreground text-background shadow-sm"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create Account
            </button>
          </div>
        </CardHeader>

        <CardContent className="pt-4">

          {error && (
            <div
              className="mb-5 flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3.5 text-xs sm:text-sm text-foreground"
              role="alert"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-foreground" />
                <span>{error}</span>
              </div>
              {/* Quick direct session link if error occurred */}
              <div className="flex items-center gap-2 pt-1 border-t border-border text-xs">
                <span className="text-muted">Quick Access:</span>
                <button
                  type="button"
                  onClick={() => handleDirectDemoSession(DEMO_ACCOUNTS[0])}
                  className="font-semibold text-foreground hover:underline cursor-pointer"
                >
                  Continue as Demo Student
                </button>
              </div>
            </div>
          )}

          {successMessage && (
            <div
              className="mb-5 flex items-start gap-3 rounded-md border border-border bg-surface-2 p-3.5 text-xs sm:text-sm text-foreground"
              role="alert"
            >
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-foreground" />
              <span>{successMessage}</span>
            </div>
          )}

          {activeTab === "login" ? (
            <div>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <Input
                    label="Institutional Email"
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="student@campusflow.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isLoading}
                  />
                </div>

                <div>
                  <div className="relative">
                    <Input
                      label="Password"
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      placeholder="CampusFlow@2026!"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={isLoading}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-[34px] text-muted hover:text-foreground transition-colors p-1"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={isLoading}
                  className="w-full mt-2 shadow-sm"
                >
                  Sign In to CampusFlow
                </Button>

                {/* 1-Tap Demo Account Chips placed below Sign In button */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <span className="text-xs text-muted font-mono">Demo:</span>
                  {DEMO_ACCOUNTS.map((demo) => (
                    <button
                      key={demo.role}
                      type="button"
                      title={`Fill ${demo.role} credentials`}
                      onClick={() => {
                        setEmail(demo.email);
                        setPassword(demo.password);
                        setError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs bg-surface-2 hover:bg-foreground hover:text-background text-foreground border border-border transition-all cursor-pointer font-medium"
                    >
                      <Sparkles className="h-3 w-3 text-muted" />
                      {demo.role}
                    </button>
                  ))}
                </div>
              </form>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <Input
                  label="Full Name"
                  id="regName"
                  name="regName"
                  type="text"
                  autoComplete="name"
                  required
                  placeholder="e.g. Jordan Smith"
                  value={regName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRegName(val);
                    if (val.trim() && !/^[A-Za-z][A-Za-z\s.'-]*$/.test(val.trim())) {
                      setRegNameError("Full name must start with an alphabet (A–Z) and contain only letters (no numbers or symbols like @, #).");
                    } else {
                      setRegNameError("");
                    }
                  }}
                  error={regNameError}
                  disabled={isLoading}
                />
              </div>

              <div>
                <Input
                  label="Institutional Email"
                  id="regEmail"
                  name="regEmail"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="jordan.smith@campusflow.edu"
                  value={regEmail}
                    onChange={(e) => { setRegEmail(e.target.value); setRegEmailError(""); }}
                    error={regEmailError}
                  disabled={isLoading}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Primary Role</label>
                  <select
                    value={regRole}
                    onChange={(e) => setRegRole(e.target.value)}
                    disabled={isLoading}
                    className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-border bg-surface-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="STUDENT">Student</option>
                    <option value="FACULTY">Faculty</option>
                    <option value="ADMIN">HOD</option>
                  </select>
                </div>

                <div>
                  <Input
                    label="Department"
                    id="regDepartment"
                    name="regDepartment"
                    type="text"
                    autoComplete="organization"
                    placeholder="e.g. Computer Science"
                    value={regDepartment}
                    onChange={(e) => setRegDepartment(e.target.value)}
                    disabled={isLoading}
                  />
                </div>
              </div>

              <div>
                <div className="relative">
                  <Input
                    label="Password"
                    id="regPassword"
                    name="regPassword"
                    type={showRegPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    placeholder="CampusFlow@2026!"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    disabled={isLoading}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((prev) => !prev)}
                    className="absolute right-3 top-[34px] text-muted hover:text-foreground transition-colors p-1"
                    aria-label={showRegPassword ? "Hide password" : "Show password"}
                    tabIndex={-1}
                  >
                    {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[10px] text-muted mt-1">
                  Must be at least 8 characters and include uppercase, lowercase, number, and special character.
                </p>
              </div>

              {error && <p role="alert" className="text-sm text-danger">{error}</p>}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={isLoading}
                className="w-full mt-3 shadow-sm"
              >
                Register &amp; Sign In to CampusFlow
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Footer copyright */}
      <p className="mt-8 text-center text-xs text-muted z-10 font-mono">
        &copy; {new Date().getFullYear()} CampusFlow Academic Platform. All rights reserved.
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center">
          <div className="h-8 w-8 rounded-full border-2 border-foreground border-t-transparent animate-spin" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
