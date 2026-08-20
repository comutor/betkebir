import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  LockKeyhole,
  Phone,
  ShieldCheck,
  Tag,
  UserRound,
  X,
} from "lucide-react";

interface SignupPageProps {
  onClose?: () => void;
  onSuccess?: (userData?: any) => void;
}

type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  icon: ReactNode;
  type?: string;
  inputMode?: "text" | "numeric";
  suffix?: ReactNode;
  error?: string;
  valid?: boolean;
};

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  icon,
  type = "text",
  inputMode,
  suffix,
  error,
  valid,
}: FieldProps) {
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-xs font-bold text-foreground">{label}</label>
      <div
        className={`flex min-h-[54px] items-center gap-2.5 rounded-[10px] border bg-background px-4 transition-colors focus-within:border-foreground ${
          error ? "border-destructive" : valid ? "border-secondary" : "border-border"
        }`}
      >
        <span className="flex text-muted-foreground">{icon}</span>
        <input
          id={id}
          aria-label={label}
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-foreground outline-none placeholder:text-muted-foreground"
        />
        {suffix}
        {valid && !suffix ? <Check className="h-4 w-4 flex-none text-secondary" strokeWidth={2.5} /> : null}
      </div>
      {error ? <span className="text-[11px] font-semibold text-destructive">{error}</span> : null}
    </div>
  );
}

export function SignupPage({ onClose, onSuccess }: SignupPageProps) {
  const [isLogin, setIsLogin] = useState(false);
  const [formData, setFormData] = useState({
    country: 'South Sudan', // Default to South Sudan
    phoneNumber: '',
    firstName: '',
    lastName: '',
    password: '',
    confirmPassword: '',
    promoCode: ''
  });

  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [showPassword, setShowPassword] = useState(false);

  const countries = [
    { name: 'South Sudan', code: '+211', short: 'SS' },
    { name: 'Uganda', code: '+256', short: 'UG' }
  ];

  const getPhonePrefix = () => {
    const country = countries.find(c => c.name === formData.country);
    return country ? country.code : '+211';
  };

  const passwordScore = useMemo(
    () =>
      [formData.password.length >= 8, /[A-Z]/.test(formData.password), /\d/.test(formData.password)].filter(Boolean)
        .length,
    [formData.password],
  );

  const validatePhoneNumber = (phoneNumber: string, country: string) => {
    if (!phoneNumber) return 'Phone number is required';
    if (phoneNumber.length !== 9) return 'Phone number must be exactly 9 digits';

    if (country === 'Uganda') {
      // MTN Uganda: 76, 77, 78, 79
      // Airtel Uganda: 70, 74, 75
      const validPrefixes = ['76', '77', '78', '79', '70', '74', '75'];
      const prefix = phoneNumber.substring(0, 2);

      if (!validPrefixes.includes(prefix)) {
        return 'Invalid number. Use MTN (76x, 77x, 78x, 79x) or Airtel (70x, 74x, 75x) numbers';
      }
    } else if (country === 'South Sudan') {
      // South Sudan: 92x prefix
      const prefix = phoneNumber.substring(0, 2);

      if (prefix !== '92') {
        return 'Invalid number. South Sudan numbers must start with 92x';
      }
    }

    return null;
  };

  const validateForm = () => {
    const newErrors: { [key: string]: string } = {};

    if (!formData.country) newErrors.country = 'Country is required';

    const phoneError = validatePhoneNumber(formData.phoneNumber, formData.country);
    if (phoneError) newErrors.phoneNumber = phoneError;

    if (!formData.password) newErrors.password = 'Password is required';

    if (!isLogin) {
      if (!formData.firstName) newErrors.firstName = 'First name is required';
      if (!formData.lastName) newErrors.lastName = 'Last name is required';
      if (formData.password !== formData.confirmPassword) {
        newErrors.confirmPassword = 'Passwords do not match';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    try {
      if (isLogin) {
        // Login with phone number and password
        const fullPhoneNumber = `${getPhonePrefix()}${formData.phoneNumber}`;
        const loginData = {
          phoneNumber: fullPhoneNumber,
          password: formData.password
        };

        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body: JSON.stringify(loginData),
        });

        const result = await response.json();

        if (response.ok) {
          onSuccess?.(result.user);
        } else {
          setErrors({ general: result.message || 'Login failed' });
        }
      } else {
        // Registration with full user data
        const fullPhoneNumber = `${getPhonePrefix()}${formData.phoneNumber}`;
        const registrationData = {
          firstName: formData.firstName,
          lastName: formData.lastName,
          country: formData.country,
          phoneNumber: fullPhoneNumber,
          password: formData.password,
          promoCode: formData.promoCode || null
        };

        const response = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body: JSON.stringify(registrationData),
        });

        const result = await response.json();

        if (response.ok) {
          onSuccess?.(result.user);
        } else {
          setErrors({ general: result.message || 'Registration failed' });
        }
      }
    } catch (error) {
      console.error('Auth error:', error);
      setErrors({ general: 'Network error. Please try again.' });
    }
  };

  const handleInputChange = (field: string, value: string) => {
    if (field === 'phoneNumber') {
      // Only allow digits and limit to 9 characters
      const numericValue = value.replace(/\D/g, '').slice(0, 9);
      setFormData(prev => ({ ...prev, [field]: numericValue }));
    } else {
      setFormData(prev => ({ ...prev, [field]: value }));
    }
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const phoneValid = formData.phoneNumber.length >= 7;

  return (
    <div className="fixed inset-0 z-[9999] flex">
      {/* Background overlay */}
      <div
        className="fixed inset-0 bg-black/50"
        onClick={onClose}
      ></div>

      {/* Sliding panel */}
      <div className="relative z-10 ml-auto h-full w-full overflow-y-auto bg-background text-foreground transition-transform duration-300 ease-in-out lg:w-1/2">
        <div className="mx-auto w-full max-w-[520px] px-5 py-6 sm:px-8 sm:py-10">
          {/* Header */}
          <header className="mb-8 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-foreground text-sm font-black text-background">b</span>
              <span>
                <span className="block text-lg font-extrabold leading-tight tracking-tight">bet<span className="text-[#a3e635]">Kebir</span></span>
                <span className="block text-[10px] font-semibold text-muted-foreground">Great bets, Great Wins</span>
              </span>
            </div>
            {onClose && (
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
               className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-border bg-background text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </header>

           <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            {isLogin ? "Back to the action" : "Your match day starts here"}
          </p>
          <h1 className="text-4xl font-black leading-none tracking-tight sm:text-[46px]">
            {isLogin ? "Log in." : "Create your account."}
          </h1>
          <p className="mt-3 max-w-[360px] text-sm leading-6 text-muted-foreground">
            {isLogin
              ? "Sign in to manage your bets, follow live football, and move money securely with mobile money."
              : "Join betKebir for faster mobile money deposits, live odds, and football picks that keep you in control."}
          </p>

          {/* Toggle Login/Signup — dark pill bar */}
           <div className="mt-6 flex rounded-[10px] bg-foreground p-1">
            <button
              type="button"
              onClick={() => setIsLogin(false)}
               className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-bold transition-colors ${
                !isLogin ? "bg-background text-foreground" : "text-background/60"
              }`}
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => setIsLogin(true)}
               className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-bold transition-colors ${
                isLogin ? "bg-background text-foreground" : "text-background/60"
              }`}
            >
              Log In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 grid gap-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Location &amp; mobile</div>

            {/* Country Selection */}
            <div className="grid gap-2">
              <label htmlFor="country" className="text-xs font-bold text-foreground">Country</label>
              <div className="relative flex min-h-[54px] items-center gap-2.5 rounded-2xl border border-border bg-background px-4 transition-colors focus-within:border-foreground">
                <span className="flex text-muted-foreground"><Tag className="h-4 w-4" /></span>
                <select
                  id="country"
                  value={formData.country}
                  onChange={(e) => handleInputChange('country', e.target.value)}
                  className="w-full appearance-none bg-transparent pr-6 text-sm font-semibold text-foreground outline-none"
                >
                  {countries.map(country => (
                    <option key={country.name} value={country.name}>
                      {country.name} ({country.code})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-4 h-4 w-4 text-muted-foreground" />
              </div>
              {errors.country && <p className="text-[11px] font-semibold text-destructive">{errors.country}</p>}
            </div>

            {/* Mobile Number */}
            <div className="grid gap-2">
              <label htmlFor="phoneNumber" className="text-xs font-bold text-foreground">Phone number</label>
              <div className="grid grid-cols-[96px_1fr] gap-2.5 sm:grid-cols-[106px_1fr]">
                <div className="flex items-center justify-center rounded-2xl border border-border bg-muted text-sm font-bold text-foreground">
                  {getPhonePrefix()}
                </div>
                <div
                  className={`flex min-h-[54px] items-center gap-2.5 rounded-2xl border bg-background px-4 transition-colors focus-within:border-foreground ${
                    errors.phoneNumber ? "border-destructive" : phoneValid ? "border-secondary" : "border-border"
                  }`}
                >
                  <span className="flex text-muted-foreground"><Phone className="h-4 w-4" /></span>
                  <input
                    id="phoneNumber"
                    type="tel"
                    inputMode="numeric"
                    value={formData.phoneNumber}
                    onChange={(e) => handleInputChange('phoneNumber', e.target.value)}
                    placeholder="712 345 678"
                    className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-foreground outline-none placeholder:text-muted-foreground"
                  />
                  {phoneValid && <Check className="h-4 w-4 flex-none text-secondary" strokeWidth={2.5} />}
                </div>
              </div>
              {errors.phoneNumber && <p className="text-[11px] font-semibold text-destructive">{errors.phoneNumber}</p>}
            </div>

            {/* Personal details — only on signup */}
            {!isLogin && (
              <>
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Personal details</div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field
                    id="firstName"
                    label="First name"
                    value={formData.firstName}
                    onChange={(v) => handleInputChange('firstName', v)}
                    placeholder="Peter"
                    icon={<UserRound className="h-4 w-4" />}
                    valid={formData.firstName.trim().length > 1}
                    error={errors.firstName}
                  />
                  <Field
                    id="lastName"
                    label="Last name"
                    value={formData.lastName}
                    onChange={(v) => handleInputChange('lastName', v)}
                    placeholder="Lado"
                    icon={<UserRound className="h-4 w-4" />}
                    valid={formData.lastName.trim().length > 1}
                    error={errors.lastName}
                  />
                </div>
              </>
            )}

            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Secure your account</div>

            {/* Password */}
            <Field
              id="password"
              label="Password"
              value={formData.password}
              onChange={(v) => handleInputChange('password', v)}
              placeholder={isLogin ? "Enter your password" : "At least 8 characters"}
              type={showPassword ? "text" : "password"}
              icon={<LockKeyhole className="h-4 w-4" />}
              error={errors.password}
              suffix={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="flex text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />

            {!isLogin && (
              <>
                {/* Password strength */}
                <div className="-mt-1">
                  <div className="flex gap-1" aria-label={`${passwordScore} of 3 password requirements met`}>
                    {[0, 1, 2].map((item) => (
                      <span
                        key={item}
                        className={`h-[3px] flex-1 rounded-full ${item < passwordScore ? "bg-secondary" : "bg-muted"}`}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10px] text-muted-foreground">
                    {passwordScore === 3 ? "Strong password" : "Use 8+ characters, one capital and one number"}
                  </p>
                </div>

                {/* Confirm Password */}
                <Field
                  id="confirmPassword"
                  label="Confirm password"
                  value={formData.confirmPassword}
                  onChange={(v) => handleInputChange('confirmPassword', v)}
                  placeholder="Repeat your password"
                  type={showPassword ? "text" : "password"}
                  icon={<LockKeyhole className="h-4 w-4" />}
                  error={
                    errors.confirmPassword ||
                    (formData.confirmPassword && formData.confirmPassword !== formData.password
                      ? "Passwords do not match"
                      : undefined)
                  }
                  valid={!!formData.confirmPassword && formData.confirmPassword === formData.password}
                />

                {/* Promo Code */}
                <Field
                  id="promoCode"
                  label="Promo code (optional)"
                  value={formData.promoCode}
                  onChange={(v) => handleInputChange('promoCode', v)}
                  placeholder="Enter code"
                  icon={<Tag className="h-4 w-4" />}
                  suffix={
                    formData.promoCode ? (
                      <button
                        type="button"
                        onClick={() => handleInputChange('promoCode', '')}
                        aria-label="Clear promo code"
                        className="flex text-muted-foreground hover:text-foreground"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    ) : undefined
                  }
                />
              </>
            )}

            {/* Error Display */}
            {errors.general && (
              <div className="flex items-start justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs font-semibold text-destructive" role="alert">
                <span>{errors.general}</span>
                <button type="button" aria-label="Dismiss error" onClick={() => setErrors(prev => ({ ...prev, general: '' }))}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              className="group mt-1 flex min-h-[54px] w-full items-center justify-center gap-3 rounded-2xl bg-foreground text-sm font-extrabold text-background transition-colors hover:bg-secondary focus:bg-secondary"
            >
              {isLogin ? 'LOG IN' : 'CREATE ACCOUNT'}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </button>

            {/* Terms and conditions for signup */}
            {!isLogin && (
              <p className="text-center text-xs leading-5 text-muted-foreground">
                By creating an account, you agree to our Terms of Service and Privacy Policy.
                You must be 18+ to register.
              </p>
            )}

            <div className="mt-2 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-foreground" strokeWidth={2.4} />
              <span>Mobile money ready</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
