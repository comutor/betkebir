import { useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (userData?: any) => void;
  onSignupClick?: () => void;
}

export function LoginModal({ isOpen, onClose, onSuccess, onSignupClick }: LoginModalProps) {
  const [formData, setFormData] = useState({
    country: 'South Sudan',
    phoneNumber: '',
    password: ''
  });
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [showPassword, setShowPassword] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);

  const countries = [
    { name: 'South Sudan', code: '+211', short: 'SS' },
    { name: 'Uganda', code: '+256', short: 'UG' }
  ];

  const selectedCountry = countries.find(c => c.name === formData.country) || countries[0];

  const getPhonePrefix = () => {
    const country = countries.find(c => c.name === formData.country);
    return country?.code || '+211';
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

  const selectCountry = (name: string) => {
    setFormData(prev => ({ ...prev, country: name }));
    setCountryOpen(false);
    if (errors.phoneNumber) {
      setErrors(prev => ({ ...prev, phoneNumber: '' }));
    }
  };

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

    const phoneError = validatePhoneNumber(formData.phoneNumber, formData.country);
    if (phoneError) newErrors.phoneNumber = phoneError;

    if (!formData.password) {
      newErrors.password = 'Password is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validateForm()) {
      try {
        const fullPhoneNumber = getPhonePrefix() + formData.phoneNumber;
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
          onSuccess(result.user);
        } else {
          setErrors({ general: result.message || 'Login failed' });
        }
      } catch (error) {
        console.error('Login error:', error);
        setErrors({ general: 'Network error. Please try again.' });
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center px-4 py-6">
      {/* Background overlay */}
      <div
        className="fixed inset-0 bg-black/50"
        onClick={onClose}
      ></div>

      {/* Login modal */}
        <div className="relative z-10 w-full max-w-md overflow-hidden rounded-[20px] border border-border bg-card text-foreground">
        {/* Header — dark banner */}
          <div className="relative overflow-hidden bg-foreground px-6 py-6 text-background">
          <div className="relative flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-background text-sm font-black text-foreground">b</span>
              <span>
                <span className="block text-lg font-extrabold leading-tight tracking-tight">bet<span className="text-[#a3e635]">Kebir</span></span>
                <span className="block text-[10px] font-semibold text-background/60">Great bets, Great Wins</span>
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
               className="rounded-[10px] p-2 text-background/70 transition-colors hover:bg-white/10 hover:text-background"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="relative mt-6">
             <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-background/60">Welcome back</p>
            <h2 className="text-3xl font-black tracking-tight">Log in</h2>
            <p className="mt-2 flex items-center gap-2 text-xs text-background/70">
              <ShieldCheck className="h-4 w-4 text-background" strokeWidth={2.4} />
              Secure account access
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {/* Country Selection */}
          <div>
            <label htmlFor="country" className="mb-2 block text-xs font-bold text-foreground">Country</label>
            <div className="relative">
              <button
                id="country"
                type="button"
                onClick={() => setCountryOpen((open) => !open)}
                 className={`flex h-14 w-full items-center justify-between rounded-[10px] border px-4 text-left transition-colors ${countryOpen ? "border-foreground bg-muted" : "border-border bg-background hover:border-muted-foreground"}`}
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-[10px] font-black text-foreground">{selectedCountry.short}</span>
                  <span className="text-sm font-semibold">{selectedCountry.name} ({selectedCountry.code})</span>
                </span>
                <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${countryOpen ? "rotate-180" : ""}`} />
              </button>
              {countryOpen && (
                <div className="absolute z-10 mt-2 w-full overflow-hidden rounded-[10px] border border-border bg-background p-1.5">
                  {countries.map((option) => (
                    <button
                      key={option.name}
                      type="button"
                      onClick={() => selectCountry(option.name)}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm hover:bg-muted"
                    >
                      <span className="flex items-center gap-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-[10px] font-black text-foreground">{option.short}</span>
                        <span className="font-semibold">{option.name} ({option.code})</span>
                      </span>
                      {formData.country === option.name && <Check className="h-4 w-4 text-foreground" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Mobile Number */}
          <div>
            <label htmlFor="phoneNumber" className="mb-2 block text-xs font-bold text-foreground">Mobile number</label>
             <div className={`flex h-14 overflow-hidden rounded-[10px] border bg-background transition-colors ${errors.phoneNumber ? "border-destructive" : "border-border focus-within:border-foreground"}`}>
              <div className="flex items-center gap-2 border-r border-border px-4 text-sm font-bold text-foreground">
                <Smartphone className="h-4 w-4" />
                {getPhonePrefix()}
              </div>
              <input
                id="phoneNumber"
                type="tel"
                inputMode="numeric"
                value={formData.phoneNumber}
                onChange={(e) => handleInputChange('phoneNumber', e.target.value)}
                placeholder="Mobile number"
                className="min-w-0 flex-1 bg-transparent px-4 text-sm font-semibold text-foreground outline-none placeholder:text-muted-foreground"
              />
            </div>
            {errors.phoneNumber ? (
              <p className="mt-2 text-[11px] font-semibold text-destructive">{errors.phoneNumber}</p>
            ) : (
              <p className="mt-2 text-[11px] text-muted-foreground">9 digits after the country prefix</p>
            )}
          </div>

          {/* Password */}
          <div>
            <label htmlFor="password" className="mb-2 block text-xs font-bold text-foreground">Password</label>
             <div className={`flex h-14 items-center rounded-[10px] border bg-background px-4 focus-within:border-foreground ${errors.password ? "border-destructive" : "border-border"}`}>
              <LockKeyhole className="mr-3 h-4 w-4 text-muted-foreground" />
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                value={formData.password}
                onChange={(e) => handleInputChange('password', e.target.value)}
                placeholder="Enter your password"
                className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-foreground outline-none placeholder:text-muted-foreground"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((visible) => !visible)}
                className="ml-2 rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && <p className="mt-2 text-[11px] font-semibold text-destructive">{errors.password}</p>}
          </div>

          {/* General Error Message */}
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
             className="group flex h-14 w-full items-center justify-center gap-3 rounded-[10px] bg-success text-sm font-extrabold text-white transition-colors hover:opacity-90 focus:opacity-90"
          >
            LOG IN
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </button>

          {/* Sign up link */}
          <p className="text-center text-sm text-muted-foreground">
            Don't have an account?{' '}
            <button
              type="button"
              className="font-bold text-foreground underline decoration-muted-foreground underline-offset-4 hover:text-muted-foreground"
              onClick={() => {
                onClose();
                if (onSignupClick) {
                  onSignupClick();
                }
              }}
            >
              Sign up here
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}
